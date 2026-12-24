---
title: MySQL 分页为什么越翻越慢：从 LIMIT OFFSET 到游标分页
date: 2026-12-24 14:36:00
tags: ["MySQL", "索引", "分页", "性能优化"]
categories:
  - 技术
description: 拆开 InnoDB 的索引与回表，讲清 LIMIT OFFSET、游标分页、延迟关联、范围分页各自的执行路径、成本模型与适用边界，以及 EXPLAIN 关键列。
---

{% note blue %}分页慢的直接原因：LIMIT offset 要先数完前面那些行。索引影响每行的读取成本，分页方式决定要数多少行。{% endnote %}

<!-- more -->

## LIMIT offset 的扫描路径

```sql
SELECT * FROM orders
WHERE status = 1
ORDER BY created_at DESC
LIMIT 500000, 20;
```

`LIMIT 500000, 20` 不是直接取第 500001 到 500020 行。InnoDB 的表按 B+ 树组织，叶子节点之间用链表串着，没有「第几行」这个地址。要拿到第 500001 行，只能从满足条件的第一行起，沿索引链往后数过 500000 行、丢掉，再取 20 行。

数组能按下标 O(1) 取值，是因为地址可算；B+ 树的节点位置由键值决定，中间隔着多少行得实际走一遍。

## EXPLAIN 看哪几列

`EXPLAIN` 里先看 `type`（`ALL` 全表扫、`index` 索引全扫、`range` 范围定位、`ref`/`eq_ref` 等值匹配）、`key`（实际选中的索引）、`rows`（预估扫描行数）、`Extra`（`Using filesort`、`Using temporary`、`Using index`）。MySQL 8.0.18 起有 `EXPLAIN ANALYZE`，会真跑一遍，给出实际扫描行数和各阶段耗时；`rows` 是估算值，受统计信息影响，线上确认以实测为准。

上面说的「沿索引链往后数」，前提是索引顺序满足 `ORDER BY`。没有这样的索引，MySQL 先筛出满足条件的行再排序，`Extra` 出现 `Using filesort`。`Using filesort` 不等于排序落盘：它只表示排序不能靠索引顺序直接得到，MySQL 在自己的 sort buffer 里排。对 `ORDER BY ... LIMIT N`，优化器一般用大小为 N 的优先队列维护堆；带上 offset 后需要保留前 `offset + size` 名，堆要装几十万条，内存放不下才写临时文件。

## 聚簇索引、回表与覆盖索引

InnoDB 的表本身就是按主键组织的 B+ 树，叶子节点直接存整行，叫聚簇索引。二级索引的叶子节点只存索引列加主键值。从二级索引进来又要 `SELECT *`，拿到主键后还得回聚簇索引查一次整行，叫回表；回表按主键逐条随机定位，行数一多，随机 I/O 会盖过顺序扫索引的成本。

| 索引形态 | 叶子节点存什么 | 查完整行 |
|---|---|---|
| 聚簇索引（主键） | 整行数据 | 直接读 |
| 二级索引 | 索引列 + 主键值 | 需要回表 |
| 覆盖索引 | 恰好包含查询所需全部列 | `Extra: Using index`，不回表 |

对开头那条 SQL，联合索引 `(status, created_at, id)` 的做法是：`status = 1` 等值定位到一段，段内 `created_at` 有序，InnoDB 支持反向扫描（Backward index scan），`ORDER BY created_at DESC` 不必额外排序；`id` 垫在最后，既给排序补上稳定决胜键，也让只查 `id` 的子查询能走覆盖索引。过滤列、排序列、覆盖列得压在同一条索引的前缀上。分开给 `status` 和 `created_at` 各建一个单列索引，通常只能用上其中一个。没有这条联合索引，`EXPLAIN` 的 `rows` 会从「跳 500020 行」变成「扫整张表再排」。

对索引列套函数（`DATE(created_at) = ...`）、字符串字段与数字比较触发隐式类型转换、`LIKE '%abc'` 前导通配、联合索引跳过最左列，都会让索引键失去有序性，轻则 `type=index` 扫整个索引，重则 `type=ALL` 加 filesort。

偏移分页要读 `offset + size` 行，每行至少一次索引项顺序读，不覆盖时再来一次回表。调大 `innodb_buffer_pool_size` 能把更多索引页留在内存里，行数一行没少。

## 游标分页

不传页码，传上一页最后一条记录的排序键：

```sql
-- 上一页最后一条：created_at = '2026-12-20 10:00:00', id = 84021
SELECT *
FROM orders
WHERE status = 1
  AND (created_at, id) < ('2026-12-20 10:00:00', 84021)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

行值比较等价于 `created_at < ? OR (created_at = ? AND id < ?)`，在 `(status, created_at, id)` 上更容易被优化器识别成范围定位。B+ 树按 `status = 1` 和游标值二分找到起点，沿叶子节点往后读 20 行。扫描行数与翻页深度无关，成本从 O(offset + size) 变成 O(log N + size)。前提是索引顺序和 `ORDER BY` 一致；不一致时，排序照样得做。

排序键要唯一。只按 `created_at` 排序，同一秒插入的多条记录顺序不确定，游标落在重复值中间就会漏行或重复。补上主键做第二排序键，`(created_at, id)` 在结果集里唯一。

字符串 id 也能做游标。游标只要求排序键唯一且可比较，字符串字典序同样能定位。要留意的是排序规则（collation）：`utf8mb4_unicode_ci` 大小写不敏感，PAD SPACE 规则下 `'abc'` 与 `'abc '` 相等，数据库认为相等的值不会被 `<` / `>` 分开，业务上却可能是两条记录。游标列宜用大小写敏感、不补尾空格的排序规则，至少保证业务唯一和数据库比较语义下的唯一是同一件事。随机 UUID 做聚簇主键还有写入代价：新行插进 B+ 树中间，带来页分裂和碎片化，缓冲池命中率下降；时间有序的 ID（雪花、UUIDv7 一类）能兼顾游标有序和插入局部性。

翻页期间有新行插进来，偏移分页会把原本第 21 行挤到下一页，出现重复或漏读。游标以排序键为锚点，锚点之后的插入不影响后续读取；排序键本身被 UPDATE，或游标指向的行被删除后顺序重算，才需要额外处理。

代价是不能跳到第 N 页、拿不到精确总页数，接口得返回不透明的 `next_cursor` 和 `has_more`，前端得改成「加载更多」或「上一页 / 下一页」。我一般默认用游标分页，只要排序键唯一稳定，它省掉的是随数据量抬升的整条成本曲线。

## 延迟关联

后台表格要求「直接跳到第 5000 页」时，游标分页给不了，用延迟关联（deferred join）：

```sql
SELECT o.*
FROM orders o
JOIN (
    SELECT id
    FROM orders
    WHERE status = 1
    ORDER BY created_at DESC, id DESC
    LIMIT 500000, 20
) t ON o.id = t.id
ORDER BY o.created_at DESC, o.id DESC;
```

内层只取 `id`，在 `(status, created_at, id)` 上走覆盖索引，`Extra` 出现 `Using index`，扫描 500020 条索引项、不回表；外层拿这 20 个主键做点查，回表 20 次。原始写法要回表 500020 次。

收益有前提：offset 够大、行宽够大、子查询确实走覆盖索引。窄表或前几页差别不明显。它仍然要扫描 offset 条索引项，复杂度还是 O(offset)，只是每行更便宜。offset 再涨一个数量级，一样会撞墙。真要支撑随机跳页，得限制最大可翻页数（比如只允许前 100 页，超出引导用户加筛选条件）、按时间范围或分区缩小单次查询的数据集；导出类需求走按主键范围分批的异步任务。

## 跳页、排序键与 COUNT(*)

要不要跳到任意页，决定了能不能用游标。不跳，只需要「下一页 / 加载更多」，就用游标分页；要跳，只能用带 offset 的方案，延迟关联是它的改良版，再配合页数上限把增长拦住。

排序键唯不稳定，游标就没有可靠的锚点。要么把主键补进排序键，要么退回 offset 方案。`id BETWEEN a AND b` 这样的范围分页只在主键连续、过滤条件简单时成立，主键有空洞或要按别的时间字段排序就不适用；复杂条件加模糊检索、结果集又大，交给搜索引擎或预计算。

分页接口常常还带一个 `COUNT(*)`。InnoDB 不像 MyISAM 那样存表总行数，带 `WHERE` 的精确计数要扫满足条件的索引；千万级表上它比列表查询本身还慢，换成游标分页也不会消失。只需要「还有没有下一页」，多查一条判断 `has_more` 就够；非要展示总数，宁可缓存或给近似值。

## 三个常见误判

「id 上建了索引就快」漏掉了 offset 要跳过的行数；把 `Using filesort` 直接当磁盘排序，容易把精力放到临时表空间上；只改列表 SQL 却留着 `COUNT(*)`，最贵的那条查询还在。
