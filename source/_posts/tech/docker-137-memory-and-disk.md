---
title: 退出码 137：容器内存限额、OOM killer 与 JVM 的账本
date: 2026-12-24 15:00:00
tags: ["Docker", "Linux", "JVM", "运维", "踩坑"]
categories:
  - 技术
description: 从 137 = 128 + SIGKILL 说起，讲清 cgroup 内存记账、JVM 容器感知与堆上限计算、堆外内存构成，以及 df 与 du 在磁盘满排查里的差别。
---

{% note blue %}退出码 137 = 128 + SIGKILL，发出者是 Linux 内核的 OOM killer。它按 cgroup 总量计账，Java 堆只是其中一项，元空间、线程栈、直接内存、GC 开销和页缓存都算在内。{% endnote %}

<!-- more -->

## 137 = 128 + SIGKILL

容器里的 Java 服务跑到某个阶段就退出，退出码 137，日志断在半截，没有异常堆栈，重启后在同一位置重来。

137 = 128 + 9，9 号信号是 `SIGKILL`。这个信号不是 JVM 抛的，容器运行时也不发它；资源打满时发信号的是 Linux 内核的 OOM killer。进程被从外部终止，没有机会执行 finally、刷出还没落盘的日志缓冲，也不会触发只在 Java 层 OOM 时工作的 `-XX:+HeapDumpOnOutOfMemoryError`。

Java 堆 OOM 是另一回事：JVM 抛 `java.lang.OutOfMemoryError`，只记堆这一本账，第一手证据是 GC 日志、堆转储和对象引用链，要查的是谁在持有对象、队列有没有上界。容器 OOMKilled 记的是整个 cgroup 的总账，证据在 `docker inspect`、内核 OOM 日志和 `memory.events`，要算的是进程总账和容器限额的差。

光看 137 还不能认定是 cgroup OOM，手动 `kill -9`、宿主机层面的 OOM killer 也是 137。确认要看三处：`docker inspect <容器>` 的 `State.OOMKilled` 与 `State.ExitCode`；`dmesg | grep -i oom` 或 `journalctl -k` 的 `Memory cgroup out of memory: Killed process ...`；cgroup v2 下 `/sys/fs/cgroup/memory.events` 的 `oom_kill` 计数。

内核触发 OOM killer 的条件是这个 cgroup 自己的用量到了上限，且回收页缓存、换出匿名页后仍降不下来。宿主机还剩一大半内存，容器照样会被杀。`free -h` 看宿主机余量，对这个判断没有帮助。

## cgroup 限额与 UseContainerSupport

Docker 的 `-m` / `--memory`（Compose 里是 `deploy.resources.limits.memory`）落到 cgroup 内存控制器：v1 是 `memory.limit_in_bytes`，v2 是 `memory.max`；当前用量对应 `memory.usage_in_bytes` / `memory.current`，后者包含页缓存。

JVM 启动时要按「它认为可用的内存」推算默认堆上限。老版本 JVM 不看 cgroup，只读宿主机物理内存；64G 机器上给容器限 2G，它按 64G 的四分之一开十几 G 的堆，一启动就撞限额。JDK 10 起（8u191 起回移）有 `-XX:+UseContainerSupport`，现代版本默认开启，JVM 据此读 cgroup 限额跑 ergonomics。容器里执行 `java -Xlog:os+container=trace -version`，能看到它读到的 Memory Limit。

`MaxRAMPercentage` 决定默认最大堆占可用内存的比例，默认值 25.0。显式写了 `-Xmx`，百分比参数就失效。用 `java -XX:+PrintFlagsFinal -version | grep MaxHeapSize` 比两种启动方式：只用百分比时来源标记是 `{ergonomic}`，加上 `-Xmx` 后变成 `{command line}`，MaxHeapSize 直接取命令行值。

`MaxRAMPercentage` 调高是把堆上限抬高，挤压堆外余量。容器限额管整个进程的总账，堆占得越满，留给元空间、线程栈、直接内存和 GC 的份额越少，越容易触发 OOMKilled。改百分比和调大容器限额是两件事：一个改比例，一个改总量。

> 堆占得越满，留给堆外的份额越少，越容易从 Java 层 OOM 变成内核 SIGKILL。

## 堆之外的内存

JVM 内部按区域分：Java Heap（`-Xmx` 或 `MaxRAMPercentage` 限定）、Metaspace（类元数据、常量池、方法元数据，`-XX:MaxMetaspaceSize`）、Thread Stack（线程数 × `-Xss`）、Direct Buffer（NIO/Netty 等堆外内存，不设 `-XX:MaxDirectMemorySize` 时默认跟随最大堆）、Code Cache / GC 结构（JIT 机器码，G1 的卡表、记忆集等开销）。

同一 cgroup 里还有 JVM 管不到的：页缓存（容器内文件读写被内核缓存的页，计入 `memory.current`）、其他 native 分配（JNI、libc 等）。

GC 只管堆，内核按整个 cgroup 记账，所以 GC 日志里堆才用了一半、容器照样被杀。给元空间和直接内存设上限，是给这两项封顶；设得太小会把故障从内核 SIGKILL 变成 `OutOfMemoryError: Metaspace` 或 `Direct buffer memory`，后者有堆栈、可捕获。`-XX:+ExitOnOutOfMemoryError` 只在 JVM 自己抛 OOM 时让进程尽快退出，对内核 SIGKILL 无效。我倾向于给堆外留出明确上限，让超支尽量以可诊断的形式暴露。

框架初始化时 Metaspace 与堆分配同时冲高：集中加载大量类、解析配置与映射元数据、创建代理对象和线程池。同一台机器上几个 JVM 一起启动，峰值还会叠加。启动阶段被杀，多半是几项内存在同一时刻逼近了 cgroup 上限。降堆占比、提容器限额都能缓解，一起改就分不清是哪一条起了作用。

```bash
# 容器侧：实时占用与限额
docker stats --no-stream
cat /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.max   # cgroup v2

# JVM 侧：按区域看内存（启动时需加 -XX:NativeMemoryTracking=summary）
jcmd <pid> VM.native_memory summary
```

NMT 的 `committed` 是进程向操作系统承诺的地址空间，`memory.current` 是内核实际记账的驻留内存加页缓存，两者口径不同，不能直接相减。1G swap 能缓冲瞬时抖动，但换页会拖慢 JVM 的 GC 停顿，cgroup 超限后内核依然可以杀进程。

## 归因要锁住三件事

降堆占比和提容器限额一起改，服务就算起来了，下次资源稍有变化，还是不知道该往哪个方向调。固定一边单独验证，才能知道改的是比例还是总量。

先记三件事：容器占用峰值（`docker stats` 或 `memory.current`，看它离上限有多远）、死因（`docker inspect` 的 `OOMKilled` 加内核 OOM 日志）、堆上限由谁决定（`PrintFlagsFinal` 和 `-Xlog:gc+init`，看百分比有没有被 `-Xmx` 顶掉）。给主要服务补 healthcheck 防不了 OOM，但能让反复重启变成可观测的状态变化。

## 磁盘 93% 与 df / du

同一台小机器上，内存理顺之后常接着遇到磁盘满。应用持续输出日志、按天归档又没人清理，几十 G 的盘很快被吃掉。

`df -h` 从文件系统超级块读块使用情况，看整个挂载点剩多少；`du -sh <目录>` 按目录树逐层统计还存在的文件，用来定位是谁占的。两者对不上，常见两种原因：文件已被删除但仍被进程持有句柄，`df` 仍算占用而 `du` 看不到（`lsof | grep deleted`）；Docker overlay2 的分层与容器可写层，不在你 `du` 的那个业务挂载目录里。

日志有两个来源。Docker 的 `json-file` 驱动用 `max-size` / `max-file` 限制容器 stdout / stderr 落盘的大小；应用自己写进挂载目录的历史日志，这套参数管不到，得靠应用侧滚动策略或 `logrotate` 限制单文件大小与保留份数，再配合合理的日志级别。清完历史归档后 `df -h` 从 93% 回到 50%，大头是归档文件，不是镜像或数据卷。手动删一次，过几周还会涨回来。
