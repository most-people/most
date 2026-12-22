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
  'games.mode.label': {
    'zh-CN': '模式',
    'zh-TW': '模式',
    en: 'Mode',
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
  'games.mode.locked': {
    'zh-CN': '这局下完才能换模式',
    'zh-TW': '這局下完才能換模式',
    en: 'Finish this game before changing the mode',
  },
  'games.notice': {
    'zh-CN': '仅限 18 岁以上。开始即表示你了解对方能看到你的 IP 地址。',
    'zh-TW': '僅限 18 歲以上。開始即表示你了解對方能看到你的 IP 位址。',
    en: '18+ only. By starting you understand the other player can see your IP address.',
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
  'games.cell.empty': {
    'zh-CN': '{cell} 空',
    'zh-TW': '{cell} 空',
    en: '{cell} empty',
  },
  'games.cell.black': {
    'zh-CN': '{cell} 黑子',
    'zh-TW': '{cell} 黑子',
    en: '{cell} black',
  },
  'games.cell.white': {
    'zh-CN': '{cell} 白子',
    'zh-TW': '{cell} 白子',
    en: '{cell} white',
  },
  'games.cell.blocked': {
    'zh-CN': '{cell} 禁区',
    'zh-TW': '{cell} 禁區',
    en: '{cell} blocked',
  },
  'games.cell.win': {
    'zh-CN': '{cell} 连五',
    'zh-TW': '{cell} 連五',
    en: '{cell} five in a row',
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
} as const
