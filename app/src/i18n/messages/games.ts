// Games (random-match Gomoku, docs/protocol/v2/gomoku.md). Texts follow
// the web page (src/lib/i18n/messages/games.ts).
export const gamesMessages = {
  'games.title': {
    'zh-CN': '游戏',
    'zh-TW': '遊戲',
    en: 'Games',
  },
  'games.gomoku.name': {
    'zh-CN': '五子棋',
    'zh-TW': '五子棋',
    en: 'Gomoku',
  },
  'games.gomoku.subtitle': {
    'zh-CN':
      '随机匹配一位玩家对弈，先连成五子者胜，边下边聊。匹配期间先和 AI 练手。',
    'zh-TW':
      '隨機配對一位玩家對弈，先連成五子者勝，邊下邊聊。配對期間先和 AI 練手。',
    en: 'Get matched with a random player; five in a row wins. Chat while you play, and warm up against the AI while you wait.',
  },
  'games.mode.normal': {
    'zh-CN': '正常',
    'zh-TW': '正常',
    en: 'Normal',
  },
  'games.mode.opening': {
    'zh-CN': '随机开局',
    'zh-TW': '隨機開局',
    en: 'Random opening',
  },
  'games.mode.blocked': {
    'zh-CN': '随机禁区',
    'zh-TW': '隨機禁區',
    en: 'Blocked points',
  },
  'games.mode.normal.desc': {
    'zh-CN': '空棋盘，黑先。',
    'zh-TW': '空棋盤，黑先。',
    en: 'An empty board; black moves first.',
  },
  'games.mode.opening.desc': {
    'zh-CN': '开局前在中央随机摆好黑白各 2–3 颗，每局起点都不一样。',
    'zh-TW': '開局前在中央隨機擺好黑白各 2–3 顆，每局起點都不一樣。',
    en: '2–3 stones of each color start in random places near the center, so no two games start alike.',
  },
  'games.mode.blocked.desc': {
    'zh-CN': '随机封掉 6–10 个点不能落子，挡住常见的连线。',
    'zh-TW': '隨機封掉 6–10 個點不能落子，擋住常見的連線。',
    en: '6–10 random points are closed and break up the usual lines.',
  },
  'games.mode.mixed': {
    'zh-CN': '选不同模式的人也会互相匹配，按其中一方选的模式开局。',
    'zh-TW': '選不同模式的人也會互相配對，按其中一方選的模式開局。',
    en: 'Players who pick different modes can be matched; the game uses one side’s mode.',
  },
  'games.notice': {
    'zh-CN':
      '仅限 18 岁以上。开始即表示你了解对方能看到你的 IP 地址。聊天会过滤不当用语；遇到骚扰可以举报或屏蔽对方。',
    'zh-TW':
      '僅限 18 歲以上。開始即表示你了解對方能看到你的 IP 位址。聊天會過濾不當用語；遇到騷擾可以檢舉或封鎖對方。',
    en: '18+ only. By starting you understand the other player can see your IP address. Chat is filtered for offensive words; you can report or block a player who harasses you.',
  },
  'games.start': {
    'zh-CN': '开始匹配',
    'zh-TW': '開始配對',
    en: 'Find an opponent',
  },
  'games.next': {
    'zh-CN': '换个对手',
    'zh-TW': '換個對手',
    en: 'New opponent',
  },
  'games.leave': {
    'zh-CN': '离开',
    'zh-TW': '離開',
    en: 'Leave',
  },
  'games.status.searching': {
    'zh-CN': '正在匹配对手…',
    'zh-TW': '正在配對對手…',
    en: 'Looking for an opponent…',
  },
  'games.status.lobby': {
    'zh-CN': '大厅中已连接 {count} 人',
    'zh-TW': '大廳中已連線 {count} 人',
    en: '{count} connected in the lobby',
  },
  'games.status.matched': {
    'zh-CN': '已匹配到对手',
    'zh-TW': '已配對到對手',
    en: 'Opponent found',
  },
  'games.status.left': {
    'zh-CN': '对方已离开',
    'zh-TW': '對方已離開',
    en: 'Your opponent has left',
  },
  'games.status.disconnected': {
    'zh-CN': '连接已断开',
    'zh-TW': '連線已中斷',
    en: 'The connection was lost',
  },
  'games.status.blocked': {
    'zh-CN': '你已屏蔽对方，对局已结束',
    'zh-TW': '你已封鎖對方，對局已結束',
    en: 'You blocked this player; the game is over',
  },
  'games.status.invalid': {
    'zh-CN': '对方的走法不合规则，对局已结束',
    'zh-TW': '對方的走法不合規則，對局已結束',
    en: 'Your opponent made an illegal move; the game is over',
  },
  'games.practice.title': {
    'zh-CN': '先和 AI 练一局，匹配到对手会自动切换',
    'zh-TW': '先和 AI 練一局，配對到對手會自動切換',
    en: 'Warm up against the AI; the game switches when an opponent is found',
  },
  'games.practice.again': {
    'zh-CN': '再来一局',
    'zh-TW': '再來一局',
    en: 'Play again',
  },
  'games.turn.mine': {
    'zh-CN': '轮到你',
    'zh-TW': '輪到你',
    en: 'Your move',
  },
  'games.turn.opponent': {
    'zh-CN': '等待对手落子',
    'zh-TW': '等待對手落子',
    en: 'Waiting for your opponent',
  },
  'games.turn.ai': {
    'zh-CN': 'AI 思考中…',
    'zh-TW': 'AI 思考中…',
    en: 'The AI is thinking…',
  },
  'games.result.win': {
    'zh-CN': '你赢了',
    'zh-TW': '你贏了',
    en: 'You win',
  },
  'games.result.lose': {
    'zh-CN': '你输了',
    'zh-TW': '你輸了',
    en: 'You lose',
  },
  'games.result.draw': {
    'zh-CN': '平局',
    'zh-TW': '平局',
    en: 'Draw',
  },
  'games.player.me': {
    'zh-CN': '你',
    'zh-TW': '你',
    en: 'You',
  },
  'games.player.opponent': {
    'zh-CN': '对手',
    'zh-TW': '對手',
    en: 'Opponent',
  },
  'games.player.ai': {
    'zh-CN': 'AI',
    'zh-TW': 'AI',
    en: 'AI',
  },
  'games.color.black': {
    'zh-CN': '执黑',
    'zh-TW': '執黑',
    en: 'Black',
  },
  'games.color.white': {
    'zh-CN': '执白',
    'zh-TW': '執白',
    en: 'White',
  },
  'games.chat.placeholder': {
    'zh-CN': '和对手说点什么',
    'zh-TW': '和對手說點什麼',
    en: 'Say something to your opponent',
  },
  'games.chat.waiting': {
    'zh-CN': '匹配到对手后可以聊天',
    'zh-TW': '配對到對手後可以聊天',
    en: 'Chat opens once you have an opponent',
  },
  'games.chat.empty': {
    'zh-CN': '还没有消息',
    'zh-TW': '還沒有訊息',
    en: 'No messages yet',
  },
  'games.chat.new': {
    'zh-CN': '对手：{text}',
    'zh-TW': '對手：{text}',
    en: 'Opponent: {text}',
  },
  'games.error.action': {
    'zh-CN': '操作失败',
    'zh-TW': '操作失敗',
    en: 'Something went wrong',
  },
  'games.board': {
    'zh-CN': '棋盘',
    'zh-TW': '棋盤',
    en: 'Board',
  },
  'games.entry': {
    'zh-CN': '随机匹配一位玩家下五子棋，边下边聊',
    'zh-TW': '隨機配對一位玩家下五子棋，邊下邊聊',
    en: 'Play Gomoku with a random player and chat',
  },
  'games.unavailable': {
    'zh-CN': '连接远程节点时不能玩游戏，请切回本机节点。',
    'zh-TW': '連線遠端節點時不能玩遊戲，請切回本機節點。',
    en: 'Games are not available on a remote node. Switch back to this device’s node.',
  },
  'games.error.rateLimited': {
    'zh-CN': '发得太快了，稍等几秒再发',
    'zh-TW': '發得太快了，稍等幾秒再發',
    en: 'You are sending too fast; wait a few seconds',
  },
  'games.chat.send': {
    'zh-CN': '发送',
    'zh-TW': '傳送',
    en: 'Send',
  },
  'games.report': {
    'zh-CN': '举报',
    'zh-TW': '檢舉',
    en: 'Report',
  },
  'games.report.unavailable': {
    'zh-CN': '无法打开邮件应用，请发邮件到 {email} 举报',
    'zh-TW': '無法開啟郵件 App，請寄信到 {email} 檢舉',
    en: 'Could not open your mail app. Email {email} to report.',
  },
  'games.block': {
    'zh-CN': '屏蔽',
    'zh-TW': '封鎖',
    en: 'Block',
  },
  'games.block.title': {
    'zh-CN': '屏蔽对方？',
    'zh-TW': '封鎖對方？',
    en: 'Block this player?',
  },
  'games.block.hint': {
    'zh-CN':
      '对局会立即结束，对方的消息会被隐藏。匹配是匿名的，以后仍可能再次匹配到同一个人。',
    'zh-TW':
      '對局會立即結束，對方的訊息會被隱藏。配對是匿名的，之後仍可能再次配對到同一個人。',
    en: 'The game ends at once and their messages are hidden. Matching is anonymous, so you may be matched with the same person again later.',
  },
  'games.block.done': {
    'zh-CN': '已屏蔽',
    'zh-TW': '已封鎖',
    en: 'Blocked',
  },
  'games.chat.options': {
    'zh-CN': '这条消息',
    'zh-TW': '這則訊息',
    en: 'This message',
  },
  'games.chat.optionsHint': {
    'zh-CN': '长按可举报或屏蔽',
    'zh-TW': '長按可檢舉或封鎖',
    en: 'Long press to report or block',
  },
} as const
