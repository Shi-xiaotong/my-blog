(function () {
  var KEY = 'reading-theme'
  var THEMES = [
    { id: 'minimal', label: '极简' },
    { id: 'paper', label: '纸感' },
    { id: 'tech', label: '技术' },
    { id: 'large', label: '大字' },
    { id: 'compact', label: '紧凑' },
    { id: 'magazine', label: '杂志' },
    { id: 'sepia', label: '暖纸' }
  ]

  function isValid(id) {
    return THEMES.some(function (t) { return t.id === id })
  }

  function current() {
    var saved = ''
    try { saved = localStorage.getItem(KEY) || '' } catch (e) {}
    return isValid(saved) ? saved : 'minimal'
  }

  function apply(id) {
    document.documentElement.setAttribute('data-reading-theme', id)
    var box = document.querySelector('.reading-theme-switcher')
    if (!box) return
    Array.prototype.forEach.call(box.querySelectorAll('button'), function (btn) {
      var active = btn.getAttribute('data-theme') === id
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-pressed', active ? 'true' : 'false')
    })
  }

  function init() {
    var post = document.getElementById('post')
    if (!post) return

    apply(current())

    if (document.querySelector('.reading-theme-switcher')) return

    var box = document.createElement('div')
    box.className = 'reading-theme-switcher'

    var label = document.createElement('span')
    label.className = 'label'
    label.textContent = '阅读模板'
    box.appendChild(label)

    THEMES.forEach(function (theme) {
      var btn = document.createElement('button')
      btn.type = 'button'
      btn.setAttribute('data-theme', theme.id)
      btn.textContent = theme.label
      btn.addEventListener('click', function () {
        try { localStorage.setItem(KEY, theme.id) } catch (e) {}
        apply(theme.id)
      })
      box.appendChild(btn)
    })

    var article = post.querySelector('#article-container') || post
    post.insertBefore(box, article)
    apply(current())
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
  window.addEventListener('pjax:complete', init)
})()
