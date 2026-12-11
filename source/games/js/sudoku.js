/**
 * 数独 · 水星引力
 * 依赖页面元素见 /games/sudoku.html
 * 功能：唯一解题目生成 / 笔记 / 错误限制 / 暂停 / 提示 / 撤销 / 键盘 / 进度保存
 */
(function () {
  'use strict';

  var SAVE_KEY = 'shui-xing-sudoku-save';
  var DIFF_LABEL = { easy: '简单', medium: '中等', hard: '困难', expert: '专家' };
  var DIFF_REMOVE = { easy: 40, medium: 48, hard: 54, expert: 58 };

  var puzzle, solution, board, marks, given, selected, pencilMode, notes;
  var errors, maxErrors, hints, history, seconds, timerId, paused, difficulty, hintCell, won;

  var $ = function (id) { return document.getElementById(id); };

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* ── 求解器：统计解的数量，最多数到 limit 个就停 ── */
  function countSolutions(grid, limit) {
    var count = 0;
    function solve() {
      if (count >= limit) return;
      var bestR = -1, bestC = -1, bestCandidates = null;
      for (var r = 0; r < 9; r++) {
        for (var c = 0; c < 9; c++) {
          if (grid[r][c] !== 0) continue;
          var cand = candidates(grid, r, c);
          if (!cand.length) return;
          if (bestCandidates === null || cand.length < bestCandidates.length) {
            bestR = r; bestC = c; bestCandidates = cand;
            if (cand.length === 1) break;
          }
        }
        if (bestCandidates && bestCandidates.length === 1) break;
      }
      if (bestR === -1) { count++; return; }
      for (var i = 0; i < bestCandidates.length; i++) {
        grid[bestR][bestC] = bestCandidates[i];
        solve();
        grid[bestR][bestC] = 0;
        if (count >= limit) return;
      }
    }
    solve();
    return count;
  }

  function candidates(grid, r, c) {
    var used = {};
    for (var i = 0; i < 9; i++) {
      used[grid[r][i]] = 1;
      used[grid[i][c]] = 1;
    }
    var br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
    for (var rr = br; rr < br + 3; rr++) {
      for (var cc = bc; cc < bc + 3; cc++) used[grid[rr][cc]] = 1;
    }
    var out = [];
    for (var n = 1; n <= 9; n++) if (!used[n]) out.push(n);
    return out;
  }

  /* ── 生成完整解 ── */
  function generateSolution() {
    var grid = Array.from({ length: 9 }, function () { return Array(9).fill(0); });
    function fill(pos) {
      if (pos === 81) return true;
      var r = Math.floor(pos / 9), c = pos % 9;
      var nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      for (var i = 0; i < nums.length; i++) {
        if (candidates(grid, r, c).indexOf(nums[i]) === -1) continue;
        grid[r][c] = nums[i];
        if (fill(pos + 1)) return true;
        grid[r][c] = 0;
      }
      return false;
    }
    fill(0);
    return grid;
  }

  /* ── 生成题目：挖空并保证唯一解 ── */
  function generatePuzzle(diff) {
    var sol = generateSolution();
    var puz = sol.map(function (row) { return row.slice(); });
    var target = DIFF_REMOVE[diff];
    var removed = 0;
    var order = shuffle(Array.from({ length: 81 }, function (_, i) { return i; }));
    for (var i = 0; i < order.length && removed < target; i++) {
      var idx = order[i], r = Math.floor(idx / 9), c = idx % 9;
      var backup = puz[r][c];
      puz[r][c] = 0;
      if (countSolutions(puz, 2) !== 1) {
        puz[r][c] = backup; // 恢复，保证唯一解
      } else {
        removed++;
      }
    }
    return { puzzle: puz, solution: sol };
  }

  /* ── 存档 ── */
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        difficulty: difficulty, puzzle: puzzle, solution: solution, board: board,
        marks: marks, given: given, errors: errors, hints: hints, seconds: seconds,
        won: won
      }));
    } catch (e) { /* 隐私模式下忽略 */ }
  }
  function load() {
    try {
      var data = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!data || !data.puzzle || !data.solution || data.puzzle.length !== 9) return false;
      puzzle = data.puzzle; solution = data.solution; board = data.board;
      marks = data.marks; given = data.given;
      difficulty = DIFF_LABEL[data.difficulty] ? data.difficulty : 'hard';
      errors = data.errors || 0; hints = typeof data.hints === 'number' ? data.hints : 3;
      seconds = data.seconds || 0; won = !!data.won;
      maxErrors = 3;
      history = []; selected = null; pencilMode = false; paused = false; hintCell = null;
      return true;
    } catch (e) { return false; }
  }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }

  /* ── 新游戏 ── */
  function newGame(diff) {
    difficulty = diff || difficulty || 'hard';
    var d = generatePuzzle(difficulty);
    puzzle = d.puzzle; solution = d.solution;
    board = puzzle.map(function (row) { return row.slice(); });
    given = puzzle.map(function (row) { return row.map(function (v) { return v !== 0; }); });
    marks = Array.from({ length: 9 }, function () {
      return Array.from({ length: 9 }, function () { return []; });
    });
    errors = 0; maxErrors = 3; hints = 3; won = false;
    history = []; selected = null; pencilMode = false; paused = false; hintCell = null;
    seconds = 0;
    startTimer();
    syncLabels();
    updateUndo();
    render();
    renderNumpad();
    save();
  }

  /* ── 计时 ── */
  function fmtTime(s) {
    var m = Math.floor(s / 60), sec = s % 60;
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  }
  function startTimer() {
    clearInterval(timerId);
    timerId = setInterval(function () {
      if (paused || won) return;
      seconds++;
      $('timer').textContent = fmtTime(seconds);
      if (seconds % 5 === 0) save();
    }, 1000);
    $('timer').textContent = fmtTime(seconds);
  }
  function setPaused(state) {
    paused = state;
    $('pauseMask').classList.toggle('show', paused);
    $('pauseBtn').title = paused ? '继续' : '暂停';
    $('pauseBtn').innerHTML = paused
      ? '<svg viewBox="0 0 24 24"><polygon points="7,4 20,12 7,20"/></svg>'
      : '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  }

  /* ── 同步顶部标签与按钮状态 ── */
  function syncLabels() {
    $('diffLabel').textContent = DIFF_LABEL[difficulty];
    $('diffBtnLabel').textContent = DIFF_LABEL[difficulty];
    $('errors').textContent = errors + '/' + maxErrors;
    $('errors').classList.toggle('danger', errors > 0);
    $('hintBadge').textContent = hints;
    $('hintBtn').disabled = hints <= 0;
    $('noteBadge').textContent = pencilMode ? 'ON' : 'OFF';
    $('noteBadge').classList.toggle('on', pencilMode);
    $('noteBtn').classList.toggle('active', pencilMode);
    document.querySelectorAll('#diffMenu button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.diff === difficulty);
    });
  }

  /* ── 渲染棋盘 ── */
  function render() {
    var boardEl = $('board');
    boardEl.innerHTML = '';
    var selVal = selected ? board[selected.r][selected.c] : 0;
    for (var r = 0; r < 9; r++) {
      for (var c = 0; c < 9; c++) {
        var cell = document.createElement('div');
        var classes = ['sd-cell'];
        if (c === 2 || c === 5) classes.push('box-r');
        if (r === 2 || r === 5) classes.push('box-b');
        if (c === 8) classes.push('col-8');
        if (r === 8) classes.push('row-8');

        var isSel = selected && selected.r === r && selected.c === c;
        var isPeer = selected && (selected.r === r || selected.c === c ||
          (Math.floor(selected.r / 3) === Math.floor(r / 3) && Math.floor(selected.c / 3) === Math.floor(c / 3)));
        var isSame = selVal && board[r][c] === selVal;

        if (isSel) classes.push('sel');
        else if (isSame) classes.push('same');
        else if (isPeer) classes.push('peer');

        if (given[r][c]) classes.push('given');
        else if (board[r][c]) classes.push('user');

        var wrong = !given[r][c] && board[r][c] && board[r][c] !== solution[r][c];
        if (wrong) classes.push('conflict');
        if (hintCell && hintCell.r === r && hintCell.c === c) classes.push('hint-cell');
        cell.className = classes.join(' ');
        cell.dataset.r = r; cell.dataset.c = c;

        if (board[r][c]) {
          cell.textContent = board[r][c];
        } else if (marks[r][c].length) {
          var pencil = document.createElement('div');
          pencil.className = 'sd-pencil';
          for (var n = 1; n <= 9; n++) {
            var s = document.createElement('span');
            s.textContent = marks[r][c].indexOf(n) !== -1 ? n : '';
            pencil.appendChild(s);
          }
          cell.appendChild(pencil);
        }
        boardEl.appendChild(cell);
      }
    }
  }

  /* ── 渲染数字键盘（显示每个数字剩余可填数量） ── */
  function renderNumpad() {
    var counts = {};
    for (var n = 1; n <= 9; n++) counts[n] = 0;
    for (var r = 0; r < 9; r++) {
      for (var c = 0; c < 9; c++) {
        if (board[r][c] === solution[r][c]) counts[board[r][c]]++;
      }
    }
    var pad = $('numpad');
    pad.innerHTML = '';
    for (var i = 1; i <= 9; i++) {
      var btn = document.createElement('button');
      btn.className = 'sd-num' + (counts[i] >= 9 ? ' done' : '');
      btn.innerHTML = i + '<small>' + (9 - counts[i]) + '</small>';
      btn.dataset.num = i;
      btn.setAttribute('aria-label', '填入 ' + i);
      pad.appendChild(btn);
    }
  }

  function selectCell(r, c) {
    if (paused || won) return;
    selected = { r: r, c: c };
    render();
  }

  function pushHistory(entry) {
    history.push(entry);
    if (history.length > 200) history.shift();
    updateUndo();
  }
  function updateUndo() {
    $('undoBtn').disabled = history.length === 0;
  }

  function toggleMark(n) {
    if (!selected || given[selected.r][selected.c]) return;
    var arr = marks[selected.r][selected.c];
    var idx = arr.indexOf(n);
    if (idx === -1) { arr.push(n); arr.sort(); } else { arr.splice(idx, 1); }
    pushHistory({ type: 'mark', r: selected.r, c: selected.c, n: n, added: idx === -1 });
    save();
    render();
  }

  function inputNum(n) {
    if (!selected || paused || won) return;
    var r = selected.r, c = selected.c;
    if (given[r][c]) return;
    if (pencilMode) { toggleMark(n); return; }
    if (board[r][c] === n) return;
    pushHistory({ type: 'value', r: r, c: c, prev: board[r][c], prevMarks: marks[r][c].slice() });
    board[r][c] = n;
    marks[r][c] = [];
    if (n !== solution[r][c]) {
      errors++;
      if (errors >= maxErrors) {
        syncLabels(); render(); renderNumpad(); save();
        showDialog('💔', '游戏结束', '错误次数已达 3 次。<br>别灰心，换个思路再来一局吧。', true);
        won = true;
        return;
      }
      toast('这个数字不对哦');
    }
    syncLabels();
    render();
    renderNumpad();
    save();
    checkWin();
  }

  function erase() {
    if (!selected || paused || won || given[selected.r][selected.c]) return;
    var r = selected.r, c = selected.c;
    if (!board[r][c] && !marks[r][c].length) return;
    pushHistory({ type: 'value', r: r, c: c, prev: board[r][c], prevMarks: marks[r][c].slice() });
    board[r][c] = 0;
    marks[r][c] = [];
    render(); renderNumpad(); save();
  }

  function undo() {
    if (!history.length || paused || won) return;
    var h = history.pop();
    if (h.type === 'value') { board[h.r][h.c] = h.prev; marks[h.r][h.c] = h.prevMarks; }
    else if (h.type === 'mark') {
      var arr = marks[h.r][h.c], i = arr.indexOf(h.n);
      if (h.added && i !== -1) arr.splice(i, 1);
      if (!h.added && i === -1) { arr.push(h.n); arr.sort(); }
    }
    updateUndo();
    if (errors > 0 && h.type === 'value') { errors = Math.max(0, errors - 1); }
    syncLabels(); render(); renderNumpad(); save();
  }

  function useHint() {
    if (hints <= 0 || paused || won) return;
    var candidatesList = [];
    for (var r = 0; r < 9; r++) {
      for (var c = 0; c < 9; c++) {
        if (!given[r][c] && board[r][c] !== solution[r][c]) candidatesList.push([r, c]);
      }
    }
    if (!candidatesList.length) return;
    var pick = candidatesList[Math.floor(Math.random() * candidatesList.length)];
    var r2 = pick[0], c2 = pick[1];
    pushHistory({ type: 'value', r: r2, c: c2, prev: board[r2][c2], prevMarks: marks[r2][c2].slice() });
    board[r2][c2] = solution[r2][c2];
    marks[r2][c2] = [];
    given[r2][c2] = true; // 提示格视为已知，避免被擦除
    hints--;
    selected = { r: r2, c: c2 };
    hintCell = { r: r2, c: c2 };
    setTimeout(function () { hintCell = null; render(); }, 500);
    syncLabels(); render(); renderNumpad(); save();
    checkWin();
  }

  function checkWin() {
    for (var r = 0; r < 9; r++) {
      for (var c = 0; c < 9; c++) {
        if (board[r][c] !== solution[r][c]) return;
      }
    }
    won = true;
    clearInterval(timerId);
    clearSave();
    showDialog('🎉', '恭喜完成', '难度：' + DIFF_LABEL[difficulty] + '<br>用时：' + fmtTime(seconds) + '　错误：' + errors + ' 次', false);
  }

  function showDialog(icon, title, text, isFail) {
    $('dlgIcon').textContent = icon;
    $('dlgTitle').textContent = title;
    $('dlgText').innerHTML = text;
    $('dlgClose').textContent = isFail ? '再看看' : '看看棋盘';
    $('overlay').classList.add('show');
  }

  var toastTimer;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1600);
  }

  /* ── 事件绑定 ── */
  function bind() {
    $('board').addEventListener('click', function (e) {
      var cell = e.target.closest('.sd-cell');
      if (!cell) return;
      selectCell(+cell.dataset.r, +cell.dataset.c);
    });
    $('numpad').addEventListener('click', function (e) {
      var btn = e.target.closest('.sd-num');
      if (!btn || btn.classList.contains('done')) return;
      if (!selected) { toast('请先选择一个格子'); return; }
      inputNum(+btn.dataset.num);
    });
    $('newGameBtn').addEventListener('click', function () { newGame(difficulty); });
    $('undoBtn').addEventListener('click', undo);
    $('eraseBtn').addEventListener('click', erase);
    $('noteBtn').addEventListener('click', function () {
      pencilMode = !pencilMode;
      syncLabels();
    });
    $('hintBtn').addEventListener('click', useHint);
    $('pauseBtn').addEventListener('click', function () { setPaused(!paused); });
    $('resumeBtn').addEventListener('click', function () { setPaused(false); });
    $('dlgNew').addEventListener('click', function () {
      $('overlay').classList.remove('show');
      newGame(difficulty);
    });
    $('dlgClose').addEventListener('click', function () {
      $('overlay').classList.remove('show');
      if (errors >= maxErrors) newGame(difficulty);
    });

    var diffBtn = $('diffBtn'), diffMenu = $('diffMenu');
    diffBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      diffMenu.classList.toggle('open');
    });
    diffMenu.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      diffMenu.classList.remove('open');
      if (b.dataset.diff !== difficulty) newGame(b.dataset.diff);
    });
    document.addEventListener('click', function (e) {
      if (!diffMenu.contains(e.target) && e.target !== diffBtn) diffMenu.classList.remove('open');
    });

    document.addEventListener('keydown', function (e) {
      if ($('overlay').classList.contains('show')) return;
      if (e.key >= '1' && e.key <= '9') { e.preventDefault(); inputNum(+e.key); return; }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') { e.preventDefault(); erase(); return; }
      if (e.key.toLowerCase() === 'n') { e.preventDefault(); pencilMode = !pencilMode; syncLabels(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      var map = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (map[e.key]) {
        e.preventDefault();
        var r = selected ? selected.r : 0, c = selected ? selected.c : 0;
        r = Math.max(0, Math.min(8, r + map[e.key][0]));
        c = Math.max(0, Math.min(8, c + map[e.key][1]));
        selectCell(r, c);
      }
    });
  }

  /* ── 启动 ── */
  function init() {
    bind();
    if (!load()) newGame('hard');
    else {
      startTimer();
      setPaused(false);
      syncLabels();
      render();
      renderNumpad();
      updateUndo();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Pjax 场景：重新初始化
  document.addEventListener('pjax:complete', function () { setTimeout(init, 0); });
})();
