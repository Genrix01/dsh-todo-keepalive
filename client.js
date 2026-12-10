/* dsh-todo-keepalive — client half
 *
 * 把 ui-conversation 自带的 todo dock（默认折叠）换成默认展开的 step checklist。
 *
 * 注册：同名 slot（conversation.input.dock）+ 同一个 id（todo）+ 更低优先级
 * ——按 slots 遮蔽规则「同 id 优先级不同时最低者渲染」，自带那条被遮蔽而非共存。
 *
 * 尺寸不写死 px：宿主用 --dsh-composer-* 自定义属性控制输入区几何，自带面板正是用
 * 它们算宽度并对齐输入框（见 TodoPanel.module.css）。照抄同一套算式，卡片才会跟
 * 输入框左右对齐、同宽收边；写死 max-width 会让它自己缩在左边，与 composer 错位。
 */
window.__ModuleLoader__.load({
  id: 'dsh-todo-keepalive',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    var react = require('react')
    var h = react.createElement
    var useState = react.useState
    var useEffect = react.useEffect

    var STYLE_ID = 'todo-keepalive-style'
    var CSS = [
      '@keyframes tkPulse{0%,100%{opacity:.35;transform:scale(.78)}50%{opacity:1;transform:scale(1)}}',
      '.tk-card{box-sizing:border-box;flex:none;overflow:hidden;margin:0 auto;',
      '--tk-clear:var(--dsh-composer-side-clearance,0px);',
      '--tk-inset:var(--dsh-composer-dock-inset,0px);',
      '--tk-max:var(--dsh-composer-card-max-width,760px);',
      'width:calc(100% - var(--tk-clear) - var(--tk-clear) - var(--tk-inset) - var(--tk-inset) - var(--tk-inset) - var(--tk-inset));',
      'max-width:calc(var(--tk-max) - var(--tk-inset) - var(--tk-inset));',
      'border:0;--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);',
      'border-radius:var(--dsw-radius-lg);',
      'background:var(--dsw-specific-menu,rgba(127,127,127,.06));',
      'box-shadow:var(--dsw-elevation-panel,0 1px 2px rgba(0,0,0,.25));',
      'backdrop-filter:var(--dsw-menu-backdrop-filter,none);',
      'color:var(--dsw-alias-label-primary,inherit);font-size:.86em;line-height:1.5}',
      '.tk-body{display:flex;flex-direction:column;gap:.5em;padding:.35em .75em .5em}',
      '.tk-head{display:flex;align-items:center;gap:.6em;width:100%;border:0;background:transparent;',
      'color:inherit;font:inherit;text-align:left;cursor:pointer;padding:.1em 0}',
      '.tk-title{font-weight:500}',
      '.tk-frac{font-variant-numeric:tabular-nums;opacity:.55}',
      '.tk-meta{margin-left:auto;display:flex;gap:.45em;font-size:.92em;white-space:nowrap;',
      'color:var(--dsw-alias-label-tertiary,inherit)}',
      '.tk-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.15em;',
      'max-height:min(38vh,320px);overflow-y:auto;overscroll-behavior:contain;',
      '--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);',
      '--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}',
      '.tk-row{display:flex;align-items:flex-start;gap:.55em;padding:.1em 0;',
      'color:var(--dsw-alias-label-secondary,inherit)}',
      '.tk-glyph{flex:none;width:1em;text-align:center}',
      '.tk-text{flex:1;min-width:0;overflow-wrap:anywhere}',
      '.tk-done .tk-text{opacity:.55}',
      '.tk-pending .tk-glyph,.tk-pending .tk-text{opacity:.45}',
      '.tk-active .tk-text{font-weight:500}',
      '.tk-active .tk-glyph{animation:tkPulse 1.4s ease-in-out infinite}',
      '.tk-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}',
      '@media (prefers-reduced-motion:reduce){.tk-active .tk-glyph{animation:none;opacity:1}}',
    ].join('')

    function ensureStyle() {
      if (typeof document === 'undefined') return
      if (document.getElementById(STYLE_ID) !== null) return
      var tag = document.createElement('style')
      tag.id = STYLE_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    function glyph(status) {
      if (status === 'completed') return '\u2713'
      if (status === 'in_progress') return '\u25CF'
      return '\u25CB'
    }

    function label(status) {
      if (status === 'completed') return '已完成'
      if (status === 'in_progress') return '进行中'
      return '待处理'
    }

    function classOf(status) {
      if (status === 'completed') return 'tk-row tk-done'
      if (status === 'in_progress') return 'tk-row tk-active'
      return 'tk-row tk-pending'
    }

    function Panel(props) {
      var todos = props.todos
      var openState = useState(true)
      var open = openState[0]
      var setOpen = openState[1]

      useEffect(function () { ensureStyle() }, [])

      if (!Array.isArray(todos) || todos.length === 0) return null

      var done = 0
      var active = 0
      for (var i = 0; i < todos.length; i++) {
        if (todos[i].status === 'completed') done++
        else if (todos[i].status === 'in_progress') active++
      }
      var pending = todos.length - done - active

      var meta = ['已完成 ' + done]
      if (active > 0) meta.push('进行中 ' + active)
      if (pending > 0) meta.push('待处理 ' + pending)

      var head = h('button', {
        type: 'button',
        className: 'tk-head',
        'aria-expanded': open,
        title: open ? '收起清单' : '展开清单',
        onClick: function () { setOpen(!open) },
      },
        h('span', { className: 'tk-title' }, '任务'),
        h('span', { className: 'tk-frac' }, done + '/' + todos.length),
        h('span', { className: 'tk-meta' }, meta.join(' \u00B7 ')),
      )

      var children = [head]
      if (open) {
        var rows = []
        for (var j = 0; j < todos.length; j++) {
          var item = todos[j]
          rows.push(h('li', { className: classOf(item.status), key: (item.content || '') + ':' + j },
            h('span', { className: 'tk-glyph', 'aria-hidden': true }, glyph(item.status)),
            h('span', { className: 'tk-sr' }, label(item.status) + '：'),
            h('span', { className: 'tk-text' }, String(item.content || '')),
          ))
        }
        children.push(h('ul', { className: 'tk-list' }, rows))
      }

      return h('section', {
        className: 'tk-card',
        'data-testid': 'todo-keepalive-panel',
        'aria-label': '任务进度 ' + done + '/' + todos.length,
      }, [h('div', { className: 'tk-body', key: 'body' }, children)])
    }

    function Dock(props) {
      var useProjection = props.useProjection
      var todos = typeof useProjection === 'function' ? useProjection('todos') : null
      return h(Panel, { todos: todos })
    }

    function apply(ctx) {
      ctx.slots.inject('conversation.input.dock', function () {
        return ctx.slots.register(
          { name: 'conversation.input.dock', id: 'todo', order: 0, priority: -1 },
          function (props) { return h(Dock, props) },
        )
      })
    }

    exports.name = 'dsh-todo-keepalive'
    exports.inject = ['slots']
    exports.apply = apply
    return module.exports
  }
})
