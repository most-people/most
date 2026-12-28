export const reportMessages = {
  'report.title': {
    'zh-CN': '举报 {name}',
    'zh-TW': '檢舉 {name}',
    en: 'Report {name}',
  },
  'report.reason.question': {
    'zh-CN': '对方做了什么？',
    'zh-TW': '對方做了什麼？',
    en: 'What did they do?',
  },
  'report.reason.harassment': {
    'zh-CN': '骚扰、辱骂',
    'zh-TW': '騷擾、辱罵',
    en: 'Harassment or abuse',
  },
  'report.reason.fraud': {
    'zh-CN': '欺诈骗钱',
    'zh-TW': '詐騙',
    en: 'Fraud or scam',
  },
  'report.reason.explicit': {
    'zh-CN': '色情或暴力',
    'zh-TW': '色情或暴力',
    en: 'Sexual or violent content',
  },
  'report.reason.infringement': {
    'zh-CN': '侵犯我的权利',
    'zh-TW': '侵犯我的權利',
    en: 'Violated my rights',
  },
  'report.reason.other': {
    'zh-CN': '其他',
    'zh-TW': '其他',
    en: 'Something else',
  },
  'report.evidence.title': {
    'zh-CN': '勾选对方的消息作为证据',
    'zh-TW': '勾選對方的訊息作為證據',
    en: 'Choose their messages as evidence',
  },
  'report.evidence.empty': {
    'zh-CN': '这个频道里没有已加载的对方消息，可以在下面说明。',
    'zh-TW': '這個頻道裡沒有已載入的對方訊息，可以在下面說明。',
    en: 'None of their messages are loaded in this channel. You can explain below.',
  },
  'report.evidence.file': {
    'zh-CN': '[文件] {name}',
    'zh-TW': '[檔案] {name}',
    en: '[File] {name}',
  },
  'report.note': {
    'zh-CN': '补充说明（选填）',
    'zh-TW': '補充說明（選填）',
    en: 'Anything to add (optional)',
  },
  'report.next': { 'zh-CN': '下一步', 'zh-TW': '下一步', en: 'Next' },
  'report.review.hint': {
    'zh-CN':
      '请检查内容，然后复制并发到 {email}，或直接打开邮件应用。只有你发出后我们才会收到。',
    'zh-TW':
      '請檢查內容，然後複製並寄到 {email}，或直接開啟郵件 App。只有你寄出後我們才會收到。',
    en: 'Check the text, then copy it and send it to {email}, or open your email app. We receive it only when you send it.',
  },
  'report.review.limit': {
    'zh-CN':
      '聊天由各人的设备保存，我们不能删除消息，也不能把人移出频道。想马上看不到对方，请屏蔽。',
    'zh-TW':
      '聊天由各人的裝置保存，我們不能刪除訊息，也不能把人移出頻道。想馬上看不到對方，請封鎖。',
    en: 'Chats are kept on each person’s device, so we cannot delete messages or remove people from a channel. To stop seeing this person now, block them.',
  },
  'report.copy': { 'zh-CN': '复制内容', 'zh-TW': '複製內容', en: 'Copy text' },
  'report.openMail': {
    'zh-CN': '打开邮件应用',
    'zh-TW': '開啟郵件 App',
    en: 'Open email app',
  },
  'report.mailUnavailable': {
    'zh-CN': '没有可用的邮件应用。内容已复制，请发到 {email}',
    'zh-TW': '沒有可用的郵件 App。內容已複製，請寄到 {email}',
    en: 'No email app available. The text is copied; send it to {email}.',
  },
  'report.pasteHere': {
    'zh-CN': '内容已经复制，请粘贴到这里。',
    'zh-TW': '內容已經複製，請貼在這裡。',
    en: 'The text has been copied. Paste it here.',
  },
} as const
