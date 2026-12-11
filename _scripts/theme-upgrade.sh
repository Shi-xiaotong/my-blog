#!/usr/bin/env bash
# Butterfly 主题安全升级脚本
# 用三方合并把官方新版合入你的定制版，自动保留你的改动，只报真正冲突的地方。
#
# 用法:
#   bash _scripts/theme-upgrade.sh <目标版本> --dry-run   # 生成冲突报告，不改文件
#   bash _scripts/theme-upgrade.sh <目标版本> --apply     # 实际写入 themes/butterfly
#   bash _scripts/theme-upgrade.sh --list                  # 列出可用的基线分支
#
# 示例:
#   bash _scripts/theme-upgrade.sh 5.7.3 --dry-run
#   bash _scripts/theme-upgrade.sh 5.7.3 --apply
#
# 原理见 docs/THEME_UPGRADE.md。

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

THEME_DIR="themes/butterfly"
REPO="git@github.com:jerryc127/hexo-theme-butterfly.git"

# ---------- 参数解析 ----------
if [[ "${1:-}" == "--list" ]]; then
  echo "可用基线分支（theme-base/*）："
  git branch --list 'theme-base/*' --format='  %(refname:short)' || true
  echo "当前主题版本: $(grep -m1 '"version"' "$THEME_DIR/package.json" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+')"
  exit 0
fi

TARGET="${1:-}"
MODE="${2:---dry-run}"

if [[ -z "$TARGET" ]]; then
  echo "错误：缺少目标版本。用法见脚本头部注释。" >&2
  exit 1
fi
if [[ "$MODE" != "--dry-run" && "$MODE" != "--apply" ]]; then
  echo "错误：模式只能是 --dry-run 或 --apply，收到 '$MODE'。" >&2
  exit 1
fi

# ---------- 前置检查 ----------
if [[ -n "$(git status --porcelain)" ]]; then
  echo "错误：工作区不干净，请先提交或暂存改动。" >&2
  git status --short >&2
  exit 1
fi

BASE_BRANCHES=$(git branch --list 'theme-base/*' --format='%(refname:short)')
if [[ -z "$BASE_BRANCHES" ]]; then
  echo "错误：找不到基线分支 theme-base/*，请先按 docs/THEME_UPGRADE.md 建立基线。" >&2
  exit 1
fi
# 取版本号最大的基线分支作为 base
BASE_REF=$(printf '%s\n' "$BASE_BRANCHES" | sed 's#theme-base/##' | sort -V | tail -1 | sed 's#^#theme-base/#')
CURRENT_VER=$(grep -m1 '"version"' "$THEME_DIR/package.json" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+')
echo "基线: $BASE_REF"
echo "当前主题版本: $CURRENT_VER"
echo "目标版本: $TARGET"
echo "模式: $MODE"
echo

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
BASE_DIR="$TMP/base"      # 官方旧版（基线）
OURS_DIR="$TMP/ours"      # 你的定制版
THEIRS_DIR="$TMP/theirs"  # 官方新版
MERGED_DIR="$TMP/merged"  # 合并结果
mkdir -p "$BASE_DIR" "$OURS_DIR" "$THEIRS_DIR" "$MERGED_DIR"

# ---------- 准备三棵树 ----------
echo "[1/5] 导出基线版本 $BASE_REF ..."
git archive "$BASE_REF" "$THEME_DIR" | tar -x -C "$BASE_DIR" --strip-components=2

echo "[2/5] 复制你的定制版 ..."
cp -a "$THEME_DIR/." "$OURS_DIR/"

echo "[3/5] 拉取官方 ${TARGET}（SSH 通道）..."
if ! git clone --depth 1 --branch "$TARGET" "$REPO" "$THEIRS_DIR/../official" >/dev/null 2>&1; then
  echo "错误：拉取官方版本 $TARGET 失败。检查版本号是否存在，或 SSH 网络。" >&2
  exit 1
fi
rm -rf "$THEIRS_DIR" && mkdir -p "$THEIRS_DIR"
cp -a "$THEIRS_DIR/../official/." "$THEIRS_DIR/"
rm -rf "$THEIRS_DIR/.git" "$THEIRS_DIR/../official"

# 统一换行符：官方 clone 多为 CRLF，基线/定制版为 LF。
# 不统一会导致所有文本文件被误判为"双方都改"，产生大量假冲突。
normalize_eol() {
  local dir="$1"
  find "$dir" -type f -print0 | while IFS= read -r -d '' f; do
    case "$f" in
      *.png|*.jpg|*.jpeg|*.gif|*.ico|*.webp|*.woff|*.woff2|*.ttf|*.eot|*.mp3|*.mp4|*.pdf) continue ;;
    esac
    if grep -q $'\r' "$f" 2>/dev/null; then
      perl -pi -e 's/\r\n/\n/g' "$f"
    fi
  done
}
normalize_eol "$THEIRS_DIR"

# ---------- 三方合并 ----------
echo "[4/5] 逐文件三方合并 ..."

# 收集所有相关文件的相对路径
{
  (cd "$BASE_DIR" && find . -type f | sed 's#^\./##')
  (cd "$OURS_DIR" && find . -type f | sed 's#^\./##')
  (cd "$THEIRS_DIR" && find . -type f | sed 's#^\./##')
} | sort -u > "$TMP/allfiles"

add_count=0; keep_count=0; official_count=0; merge_count=0
: > "$TMP/conflicts"
: > "$TMP/added"
: > "$TMP/report"

while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  b="$BASE_DIR/$f"; o="$OURS_DIR/$f"; t="$THEIRS_DIR/$f"; m="$MERGED_DIR/$f"
  mkdir -p "$(dirname "$m")"

  b_has=0; o_has=0; t_has=0
  [[ -f "$b" ]] && b_has=1
  [[ -f "$o" ]] && o_has=1
  [[ -f "$t" ]] && t_has=1

  # 三方都无：跳过
  [[ $b_has -eq 0 && $o_has -eq 0 && $t_has -eq 0 ]] && continue

  # 仅你有（你新增的文件）→ 保留
  if [[ $b_has -eq 0 && $o_has -eq 1 && $t_has -eq 0 ]]; then
    cp -a "$o" "$m"; keep_count=$((keep_count+1)); continue
  fi
  # 仅官方新增 → 采纳
  if [[ $b_has -eq 0 && $o_has -eq 0 && $t_has -eq 1 ]]; then
    cp -a "$t" "$m"; add_count=$((add_count+1)); echo "+ $f" >> "$TMP/added"; continue
  fi
  # 你删了且官方没变 → 保持删除（不产出文件）
  if [[ $b_has -eq 1 && $o_has -eq 0 && $t_has -eq 1 ]] && cmp -s "$b" "$t"; then
    continue
  fi
  # 官方删了但你改过 → 冲突
  if [[ $b_has -eq 1 && $o_has -eq 1 && $t_has -eq 0 ]] && ! cmp -s "$b" "$o"; then
    cp -a "$o" "$m"; echo "$f (官方删除/你已修改)" >> "$TMP/conflicts"; merge_count=$((merge_count+1)); continue
  fi
  # 官方删了且你没改 → 删除
  if [[ $b_has -eq 1 && $o_has -eq 1 && $t_has -eq 0 ]] && cmp -s "$b" "$o"; then
    continue
  fi
  # 双方都新增同名文件 → 冲突
  if [[ $b_has -eq 0 && $o_has -eq 1 && $t_has -eq 1 ]]; then
    cp -a "$o" "$m"; echo "$f (双方新增同名)" >> "$TMP/conflicts"; merge_count=$((merge_count+1)); continue
  fi

  # 三方都有
  if [[ $b_has -eq 1 && $o_has -eq 1 && $t_has -eq 1 ]]; then
    o_changed=0; t_changed=0
    cmp -s "$b" "$o" || o_changed=1
    cmp -s "$b" "$t" || t_changed=1

    if [[ $o_changed -eq 0 && $t_changed -eq 0 ]]; then
      cp -a "$o" "$m"; keep_count=$((keep_count+1)); continue
    elif [[ $o_changed -eq 0 && $t_changed -eq 1 ]]; then
      cp -a "$t" "$m"; official_count=$((official_count+1)); continue
    elif [[ $o_changed -eq 1 && $t_changed -eq 0 ]]; then
      cp -a "$o" "$m"; keep_count=$((keep_count+1)); continue
    else
      # 双方都改 → git 三方合并
      if git merge-file -p "$o" "$b" "$t" > "$m" 2>/dev/null; then
        merge_count=$((merge_count+1))
      else
        rc=$?
        if [[ $rc -gt 0 ]]; then
          echo "$f" >> "$TMP/conflicts"
          merge_count=$((merge_count+1))
        else
          echo "错误：merge-file 处理 $f 失败" >&2
          cp -a "$o" "$m"
        fi
      fi
    fi
  fi
done < "$TMP/allfiles"

# ---------- 配置增量检查 ----------
echo "[5/5] 检查官方配置增量 ..."
if [[ -f "$BASE_DIR/_config.yml" && -f "$THEIRS_DIR/_config.yml" ]]; then
  diff -u "$BASE_DIR/_config.yml" "$THEIRS_DIR/_config.yml" > "$TMP/config.diff" || true
fi

# ---------- 输出报告 ----------
echo
echo "==================== 升级报告 ($TARGET) ===================="
echo "基线:          $BASE_REF"
echo "采纳官方更新:  $official_count 个文件"
echo "保留你的定制:  $keep_count 个文件"
echo "官方新增:      $add_count 个文件"
echo "涉及双方改动:  $merge_count 个文件"
echo "冲突数:        $(wc -l < "$TMP/conflicts" | tr -d ' ') 个"
echo

if [[ -s "$TMP/conflicts" ]]; then
  echo "--- ⚠️  需要人工处理的冲突文件 ---"
  cat "$TMP/conflicts" | sed 's/^/  /'
  echo
  echo "冲突文件已用 <<<<<<< ======= >>>>>>> 标记，请人工编辑 MERGED_DIR 或按 docs/THEME_UPGRADE.md 逐项决策。"
fi

if [[ -s "$TMP/added" ]]; then
  echo "--- 官方新增文件（将加入） ---"
  cat "$TMP/added" | sed 's/^/  /'
  echo
fi

if [[ -s "$TMP/config.diff" ]]; then
  echo "--- 官方 _config.yml 增量（考虑补进主题内 _config.yml） ---"
  head -40 "$TMP/config.diff" | sed 's/^/  /'
  echo
fi

if [[ "$MODE" == "--dry-run" ]]; then
  echo "=========================================================="
  echo "DRY-RUN 完成，未修改任何文件。"
  echo "合并结果临时目录: $MERGED_DIR （退出后被清理）"
  echo "确认无误后运行: bash _scripts/theme-upgrade.sh $TARGET --apply"
  exit 0
fi

# ---------- 应用 ----------
echo "==================== 应用改动 ===================="
TAG="pre-theme-$TARGET"
if ! git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  git tag "$TAG" main
  echo "已打备份 tag: $TAG"
else
  echo "备份 tag $TAG 已存在，跳过"
fi

# 先删除当前主题目录内容，再从合并结果复制
find "$THEME_DIR" -type f -delete
cp -a "$MERGED_DIR/." "$THEME_DIR/"

echo
echo "✅ 已应用到 $THEME_DIR"
echo "下一步："
echo "  1. 若有冲突，打开上面列出的文件搜索 <<<<<<< 人工解决"
echo "  2. npm run build 验证"
echo "  3. 浏览器逐页实测"
echo "  4. git add -A && git commit -m 'upgrade butterfly theme to $TARGET'"
echo "  5. 出问题回退: git reset --hard $TAG"
