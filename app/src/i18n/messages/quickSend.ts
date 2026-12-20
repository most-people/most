// Quick send (docs/protocol/v2/chat.md §8.4).
export const quickSendMessages = {
  'quickSend.title': {
    'zh-CN': '快传',
    'zh-TW': '快傳',
    en: 'Quick send',
  },
  'quickSend.entry': {
    'zh-CN': '在你的手机、电脑和网页之间传文字和文件',
    'zh-TW': '在你的手機、電腦和網頁之間傳文字和檔案',
    en: 'Move text and files between your phones, computers and browsers',
  },
  'quickSend.entryFiles': {
    'zh-CN': '在你的手机、电脑和网页之间传文件',
    'zh-TW': '在你的手機、電腦和網頁之間傳檔案',
    en: 'Move files between your phones, computers and browsers',
  },
  'quickSend.signedOut': {
    'zh-CN': '登录后，就能在你的手机、电脑和网页之间传文字和文件。',
    'zh-TW': '登入後，就能在你的手機、電腦和網頁之間傳文字和檔案。',
    en: 'Sign in to move text and files between your phones, computers and browsers.',
  },
  'quickSend.unavailable': {
    'zh-CN': '连接远程节点时不能使用快传，请切回本机节点。',
    'zh-TW': '連線遠端節點時不能使用快傳，請切回本機節點。',
    en: 'Quick send is not available on a remote node. Switch back to this device’s node.',
  },
  'quickSend.empty': {
    'zh-CN':
      '还没有内容。登录同一账号的设备都能看到这里的内容。50 MB 以内的文件，设备在线时会自动接收。',
    'zh-TW':
      '還沒有內容。登入同一帳號的裝置都能看到這裡的內容。50 MB 以內的檔案，裝置在線時會自動接收。',
    en: 'Nothing here yet. Every device signed in to this account sees what is here. Files up to 50 MB are received automatically while a device is online.',
  },
  'quickSend.placeholder': {
    'zh-CN': '输入文字',
    'zh-TW': '輸入文字',
    en: 'Type a message',
  },
  'quickSend.send': {
    'zh-CN': '发送',
    'zh-TW': '傳送',
    en: 'Send',
  },
  'quickSend.attach': {
    'zh-CN': '发送文件',
    'zh-TW': '傳送檔案',
    en: 'Send a file',
  },
  'quickSend.loadEarlier': {
    'zh-CN': '查看更早的',
    'zh-TW': '查看更早的',
    en: 'Show earlier',
  },
  'quickSend.thisDevice': {
    'zh-CN': '本机',
    'zh-TW': '本機',
    en: 'This device',
  },
  'quickSend.from.android': {
    'zh-CN': 'Android 手机',
    'zh-TW': 'Android 手機',
    en: 'Android',
  },
  'quickSend.from.ios': {
    'zh-CN': 'iPhone',
    'zh-TW': 'iPhone',
    en: 'iPhone',
  },
  'quickSend.from.windows': {
    'zh-CN': 'Windows 电脑',
    'zh-TW': 'Windows 電腦',
    en: 'Windows',
  },
  'quickSend.from.macos': {
    'zh-CN': 'Mac',
    'zh-TW': 'Mac',
    en: 'Mac',
  },
  'quickSend.from.linux': {
    'zh-CN': 'Linux 电脑',
    'zh-TW': 'Linux 電腦',
    en: 'Linux',
  },
  'quickSend.from.web': {
    'zh-CN': '网页',
    'zh-TW': '網頁',
    en: 'Web',
  },
  'quickSend.receive': {
    'zh-CN': '接收',
    'zh-TW': '接收',
    en: 'Receive',
  },
  'quickSend.receiving': {
    'zh-CN': '正在接收…',
    'zh-TW': '正在接收…',
    en: 'Receiving…',
  },
  'quickSend.open': {
    'zh-CN': '打开',
    'zh-TW': '開啟',
    en: 'Open',
  },
  'quickSend.copy': {
    'zh-CN': '复制',
    'zh-TW': '複製',
    en: 'Copy',
  },
  'quickSend.copied': {
    'zh-CN': '已复制',
    'zh-TW': '已複製',
    en: 'Copied',
  },
  'quickSend.delete': {
    'zh-CN': '删除',
    'zh-TW': '刪除',
    en: 'Delete',
  },
  'quickSend.deleteConfirm': {
    'zh-CN': '从你所有设备的快传记录中删除这一条？文件本身不会被删除。',
    'zh-TW': '從你所有裝置的快傳記錄中刪除這一則？檔案本身不會被刪除。',
    en: 'Remove this from quick send on all your devices? The file itself is kept.',
  },
  'quickSend.failed': {
    'zh-CN': '操作失败',
    'zh-TW': '操作失敗',
    en: 'Something went wrong',
  },
} as const
