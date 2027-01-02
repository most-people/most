export const nodeMessages = {
  'node.background.title': {
    'zh-CN': 'MostBox 后台传输',
    'zh-TW': 'MostBox 背景傳輸',
    en: 'MostBox background transfer',
  },
  'node.background.description': {
    'zh-CN':
      '开启后显示持续通知，帮助本机节点在息屏时继续传输；会增加耗电，最长保持 6 小时，系统仍可能中断。',
    'zh-TW':
      '開啟後顯示持續通知，協助本機節點在息屏時繼續傳輸；會增加耗電，最長保持 6 小時，系統仍可能中斷。',
    en: 'Keeps a notification to help transfers continue with the screen off. Uses more battery, lasts up to 6 hours and may be interrupted by the system.',
  },
  'node.background.start': {
    'zh-CN': '开启后台保持',
    'zh-TW': '開啟背景保持',
    en: 'Enable background support',
  },
  'node.background.stop': {
    'zh-CN': '停止后台保持',
    'zh-TW': '停止背景保持',
    en: 'Stop background support',
  },
  'node.background.notification': {
    'zh-CN': '本机节点继续传输文件。停止保持后，前台仍可正常做种。',
    'zh-TW': '本機節點繼續傳輸檔案。停止保持後，前台仍可正常做種。',
    en: 'Local file transfers continue. Foreground seeding remains available after stopping support.',
  },
  'node.background.permission': {
    'zh-CN': '请允许通知后再开启后台保持。',
    'zh-TW': '請允許通知後再開啟背景保持。',
    en: 'Allow notifications before enabling background support.',
  },
  'node.background.failed': {
    'zh-CN': '后台保持未能启动，请返回前台重试。',
    'zh-TW': '背景保持未能啟動，請返回前台重試。',
    en: 'Background support could not start. Open the app and retry.',
  },

  'node.seed.queued': {
    'zh-CN': '队列中',
    'zh-TW': '佇列中',
    en: 'Queued',
  },
  'node.seed.joining': {
    'zh-CN': '加入中',
    'zh-TW': '加入中',
    en: 'Joining',
  },
  'node.seed.active': {
    'zh-CN': '做种中',
    'zh-TW': '做種中',
    en: 'Seeding',
  },
  'node.seed.paused': {
    'zh-CN': '已暂停',
    'zh-TW': '已暫停',
    en: 'Paused',
  },
  'node.seed.error': {
    'zh-CN': '错误',
    'zh-TW': '錯誤',
    en: 'Error',
  },
  'node.transfer.queued': {
    'zh-CN': '排队中',
    'zh-TW': '排隊中',
    en: 'Queued',
  },
  'node.transfer.running': {
    'zh-CN': '传输中',
    'zh-TW': '傳輸中',
    en: 'Transferring',
  },
  'node.transfer.completed': {
    'zh-CN': '已完成',
    'zh-TW': '已完成',
    en: 'Completed',
  },
  'node.transfer.failed': {
    'zh-CN': '失败',
    'zh-TW': '失敗',
    en: 'Failed',
  },
  'node.transfer.waitingCore': {
    'zh-CN': '等待核心',
    'zh-TW': '等待核心',
    en: 'Waiting for core',
  },
  'node.transfer.publish': {
    'zh-CN': '发布',
    'zh-TW': '發佈',
    en: 'Publish',
  },
  'node.transfer.download': {
    'zh-CN': '下载',
    'zh-TW': '下載',
    en: 'Download',
  },
  'node.log.info': {
    'zh-CN': '信息',
    'zh-TW': '資訊',
    en: 'Info',
  },
  'node.log.warn': {
    'zh-CN': '提醒',
    'zh-TW': '提醒',
    en: 'Warning',
  },
  'node.log.error': {
    'zh-CN': '错误',
    'zh-TW': '錯誤',
    en: 'Error',
  },
  'node.transfer.errorDetails': {
    'zh-CN': '错误详情',
    'zh-TW': '錯誤詳情',
    en: 'Error details',
  },
  'node.transfer.retrying': {
    'zh-CN': '重试中',
    'zh-TW': '重試中',
    en: 'Retrying',
  },
  'node.transfer.redownload': {
    'zh-CN': '重新下载',
    'zh-TW': '重新下載',
    en: 'Download again',
  },
  'node.transfer.reselect': {
    'zh-CN': '重新选择文件',
    'zh-TW': '重新選擇檔案',
    en: 'Choose file again',
  },
  'node.action.publish': {
    'zh-CN': '发布文件',
    'zh-TW': '發佈檔案',
    en: 'Publish file',
  },
  'node.action.receive': {
    'zh-CN': '接收文件',
    'zh-TW': '接收檔案',
    en: 'Receive file',
  },
  'node.metric.onlinePeers': {
    'zh-CN': '在线节点',
    'zh-TW': '上線節點',
    en: 'Online peers',
  },
  'node.metric.localSeeds': {
    'zh-CN': '本机做种',
    'zh-TW': '本機做種',
    en: 'Local seeds',
  },
  'node.metric.remoteFiles': {
    'zh-CN': '远程文件',
    'zh-TW': '遠端檔案',
    en: 'Remote files',
  },
  'node.metric.attachmentVerification': {
    'zh-CN': '附件校验',
    'zh-TW': '附件驗證',
    en: 'Attachment checks',
  },
  'node.metric.enabled': {
    'zh-CN': '开启',
    'zh-TW': '開啟',
    en: 'On',
  },
  'node.holding.topicJoined': {
    'zh-CN': 'Topic 已加入',
    'zh-TW': 'Topic 已加入',
    en: 'Topic joined',
  },
  'node.holding.topicWaiting': {
    'zh-CN': '等待加入 topic',
    'zh-TW': '等待加入 topic',
    en: 'Waiting to join topic',
  },
  'node.action.copied': {
    'zh-CN': '已复制',
    'zh-TW': '已複製',
    en: 'Copied',
  },
  'node.action.copyLink': {
    'zh-CN': '复制链接',
    'zh-TW': '複製連結',
    en: 'Copy link',
  },
  'node.action.saveToFiles': {
    'zh-CN': '存到文件',
    'zh-TW': '儲存到檔案',
    en: 'Save to Files',
  },
  'node.action.deleting': {
    'zh-CN': '删除中',
    'zh-TW': '刪除中',
    en: 'Deleting',
  },
  'node.empty.filesTitle': {
    'zh-CN': '还没有本机文件',
    'zh-TW': '尚無本機檔案',
    en: 'No local files yet',
  },
  'node.empty.filesBody': {
    'zh-CN': '发布或下载完成后，文件会自动加入做种列表。',
    'zh-TW': '發佈或下載完成後，檔案會自動加入做種清單。',
    en: 'Published and downloaded files are automatically added to the seeding list.',
  },
  'node.devtools.scrypt': {
    'zh-CN': 'scrypt 基准测试',
    'zh-TW': 'scrypt 基準測試',
    en: 'scrypt benchmark',
  },
  'node.devtools.scryptNative': {
    'zh-CN': '原生 scrypt 测量（Bare）',
    'zh-TW': '原生 scrypt 測量（Bare）',
    en: 'Native scrypt (Bare)',
  },
  'node.devtools.scryptRunning': {
    'zh-CN': '测量中…',
    'zh-TW': '測量中…',
    en: 'Measuring…',
  },
  'node.devtools.scryptHint': {
    'zh-CN':
      '开发版专用：测量本机派生聊天身份所需时间（N=2^14 到 2^17，每档两次），完成后复制结果。测量期间请保持应用在前台。',
    'zh-TW':
      '開發版專用：測量本機衍生聊天身分所需時間（N=2^14 到 2^17，每檔兩次），完成後複製結果。測量期間請保持應用在前景。',
    en: 'Dev builds only: measures how long this device takes to derive the chat identity (N=2^14 to 2^17, twice each). Copy the result when done and keep the app in the foreground meanwhile.',
  },
  'node.devtools.scryptProgress': {
    'zh-CN': 'N=2^{logN} 第 {attempt} 次：{percent}%',
    'zh-TW': 'N=2^{logN} 第 {attempt} 次：{percent}%',
    en: 'N=2^{logN} run {attempt}: {percent}%',
  },
  'node.diagnostics.title': {
    'zh-CN': '诊断详情',
    'zh-TW': '診斷詳情',
    en: 'Diagnostics',
  },
  'node.diagnostics.recentLogs': {
    'zh-CN': '最近 {count} 条日志',
    'zh-TW': '最近 {count} 筆日誌',
    en: '{count} recent logs',
  },
  'node.diagnostics.noLogs': {
    'zh-CN': '暂无日志',
    'zh-TW': '暫無日誌',
    en: 'No logs',
  },
  'node.diagnostics.paths': {
    'zh-CN': '连接路径：{summary}',
    'zh-TW': '連線路徑：{summary}',
    en: 'Connection paths: {summary}',
  },
  'node.path.count': {
    'zh-CN': '{label} {count}',
    'zh-TW': '{label} {count}',
    en: '{label} {count}',
  },
  'node.path.open': {
    'zh-CN': '公网直连',
    'zh-TW': '公網直連',
    en: 'Public direct',
  },
  'node.path.lan': {
    'zh-CN': '局域网',
    'zh-TW': '區域網路',
    en: 'LAN',
  },
  'node.path.holepunch': {
    'zh-CN': '打洞',
    'zh-TW': '打洞',
    en: 'Hole punched',
  },
  'node.path.direct': {
    'zh-CN': '对方直连',
    'zh-TW': '對方直連',
    en: 'Direct from peer',
  },
  'node.path.relay': {
    'zh-CN': '中继',
    'zh-TW': '中繼',
    en: 'Relay',
  },
  'node.path.unknown': {
    'zh-CN': '未知',
    'zh-TW': '未知',
    en: 'Unknown',
  },
  'node.diagnostics.emptyBody': {
    'zh-CN': '核心状态变化和传输事件会记录在这里。',
    'zh-TW': '核心狀態變化和傳輸事件會記錄在這裡。',
    en: 'Core status changes and transfer events are recorded here.',
  },
  'node.about.title': {
    'zh-CN': '关于与政策',
    'zh-TW': '關於與政策',
    en: 'About and policies',
  },
  'node.about.privacy': {
    'zh-CN': '隐私政策',
    'zh-TW': '隱私權政策',
    en: 'Privacy Policy',
  },
  'node.about.terms': {
    'zh-CN': '使用条款',
    'zh-TW': '使用條款',
    en: 'Terms of Use',
  },
  'node.about.feedback': {
    'zh-CN': '遇到问题？告诉我们',
    'zh-TW': '遇到問題？告訴我們',
    en: 'Something wrong? Tell us',
  },
  'node.about.feedbackPrompt': {
    'zh-CN':
      '遇到了什么问题？两台设备分别用什么网络（家里 Wi-Fi、手机流量、公司网络、VPN）？',
    'zh-TW':
      '遇到了什麼問題？兩台裝置分別用什麼網路（家裡 Wi-Fi、行動網路、公司網路、VPN）？',
    en: 'What went wrong? What network is each device on (home Wi-Fi, mobile data, office, VPN)?',
  },
  'node.about.support': {
    'zh-CN': '帮助与支持',
    'zh-TW': '說明與支援',
    en: 'Support',
  },
  'node.about.source': {
    'zh-CN': '保存源代码',
    'zh-TW': '儲存原始碼',
    en: 'Save source code',
  },
  'node.account.deleteAccount': {
    'zh-CN': '删除账号与数据',
    'zh-TW': '刪除帳號與資料',
    en: 'Delete account and data',
  },
  'node.connection.local': {
    'zh-CN': '本机节点',
    'zh-TW': '本機節點',
    en: 'Local node',
  },
  'node.connection.connecting': {
    'zh-CN': '正在连接',
    'zh-TW': '正在連線',
    en: 'Connecting',
  },
  'node.connection.switchLocal': {
    'zh-CN': '切回本机节点',
    'zh-TW': '切回本機節點',
    en: 'Switch to local node',
  },
  'node.connection.switchingLocal': {
    'zh-CN': '正在启动本机节点',
    'zh-TW': '正在啟動本機節點',
    en: 'Starting local node',
  },
  'node.connection.error.invalidUrl': {
    'zh-CN': '请输入有效的节点地址',
    'zh-TW': '請輸入有效的節點地址',
    en: 'Enter a valid node URL',
  },
  'node.connection.error.required': {
    'zh-CN': '请先连接一个远程 MostBox 节点',
    'zh-TW': '請先連線一個遠端 MostBox 節點',
    en: 'Connect to a remote MostBox node first',
  },
  'node.connection.error.invalidInvite': {
    'zh-CN': '邀请码无效或远程访问未启用',
    'zh-TW': '邀請碼無效或遠端存取未啟用',
    en: 'The invite code is invalid or remote access is not enabled',
  },
  'node.connection.error.identity': {
    'zh-CN': '远程节点未接受当前登录身份',
    'zh-TW': '遠端節點未接受目前登入身分',
    en: 'The remote node did not accept the signed-in identity',
  },
  'node.connection.error.switchBlocked': {
    'zh-CN': '请先完成或取消当前发布和下载',
    'zh-TW': '請先完成或取消目前發佈和下載',
    en: 'Finish or cancel active transfers before switching nodes',
  },
  'node.connection.error.unreachable': {
    'zh-CN': '无法连接远程节点，请检查地址、邀请码和网络',
    'zh-TW': '無法連線遠端節點，請檢查地址、邀請碼和網路',
    en: 'Could not connect to the remote node. Check the URL, invite, and network',
  },
  'node.connection.error.generic': {
    'zh-CN': '节点操作未完成，请稍后重试',
    'zh-TW': '節點操作未完成，請稍後重試',
    en: 'The node operation did not complete. Try again later',
  },
  'node.account.title': {
    'zh-CN': '远程账号',
    'zh-TW': '遠端帳號',
    en: 'Remote account',
  },
  'node.account.username': {
    'zh-CN': '用户名',
    'zh-TW': '使用者名稱',
    en: 'Username',
  },
  'node.account.password': {
    'zh-CN': '密码',
    'zh-TW': '密碼',
    en: 'Password',
  },
  'node.account.certTtl': {
    'zh-CN': '设备授权有效期',
    'zh-TW': '裝置授權有效期',
    en: 'Device authorization period',
  },
  'node.account.certTtl.4h': {
    'zh-CN': '4 小时',
    'zh-TW': '4 小時',
    en: '4 hours',
  },
  'node.account.certTtl.1d': { 'zh-CN': '1 天', 'zh-TW': '1 天', en: '1 day' },
  'node.account.certTtl.30d': {
    'zh-CN': '30 天',
    'zh-TW': '30 天',
    en: '30 days',
  },
  'node.account.certTtlHint': {
    'zh-CN':
      '限制这台设备访问节点的时长，修改时需要输入密码，到期前会提醒重新登录。它不影响聊天消息的签名验证，不能阻止已泄露的设备密钥冒充你发言。',
    'zh-TW':
      '限制這台裝置存取節點的時長，修改時需要輸入密碼，到期前會提醒重新登入。它不影響聊天訊息的簽署驗證，不能阻止已外洩的裝置金鑰冒充你發言。',
    en: 'Limits how long this device can access the node (changing it asks for your password); you are reminded to sign in again before it ends. It does not affect how chat message signatures are checked and cannot stop a leaked device key from posting as you.',
  },
  'node.account.certTtlHintFiles': {
    'zh-CN':
      '限制这台设备访问节点的时长，修改时需要输入密码，到期前会提醒重新登录。',
    'zh-TW':
      '限制這台裝置存取節點的時長，修改時需要輸入密碼，到期前會提醒重新登入。',
    en: 'Limits how long this device can access the node (changing it asks for your password); you are reminded to sign in again before it ends.',
  },
  'node.account.certTtlExpires': {
    'zh-CN': '当前授权到期时间：{time}',
    'zh-TW': '目前授權到期時間：{time}',
    en: 'Current authorization ends at {time}',
  },
  'node.account.certTtlPasswordHint': {
    'zh-CN': '输入密码确认修改设备授权有效期。',
    'zh-TW': '輸入密碼確認修改裝置授權有效期。',
    en: 'Enter your password to change the device authorization period.',
  },
  'node.account.certTtlConfirm': {
    'zh-CN': '确认修改',
    'zh-TW': '確認修改',
    en: 'Change',
  },
  'node.account.certTtlWrongPassword': {
    'zh-CN': '密码不正确',
    'zh-TW': '密碼不正確',
    en: 'Incorrect password',
  },
  'node.account.certTtlFailed': {
    'zh-CN': '未能修改设备授权有效期',
    'zh-TW': '未能修改裝置授權有效期',
    en: 'Could not change the device authorization period',
  },
  'node.bootstrap.title': {
    'zh-CN': 'DHT 引导节点（高级）',
    'zh-TW': 'DHT 引導節點（進階）',
    en: 'DHT bootstrap nodes (advanced)',
  },
  'node.bootstrap.desc': {
    'zh-CN':
      '留空使用默认的公共引导节点。群体也可以填写自己运行的引导节点，每行一个，格式为 host:port 或 ip@host:port。重启 App 后生效。',
    'zh-TW':
      '留空使用預設的公共引導節點。群體也可以填寫自己運行的引導節點，每行一個，格式為 host:port 或 ip@host:port。重新啟動 App 後生效。',
    en: 'Leave empty to use the default public bootstrap nodes. A group can also enter bootstrap nodes it runs itself, one per line, as host:port or ip@host:port. Takes effect after the app restarts.',
  },
  'node.bootstrap.placeholder': {
    'zh-CN': 'boot.example.org:49737',
    'zh-TW': 'boot.example.org:49737',
    en: 'boot.example.org:49737',
  },
  'node.bootstrap.save': {
    'zh-CN': '保存',
    'zh-TW': '儲存',
    en: 'Save',
  },
  'node.bootstrap.saved': {
    'zh-CN': '已保存，重启 App 后生效',
    'zh-TW': '已儲存，重新啟動 App 後生效',
    en: 'Saved. Restart the app to apply it.',
  },
  'node.bootstrap.invalid': {
    'zh-CN': '这些条目格式不正确：{entries}',
    'zh-TW': '這些項目格式不正確：{entries}',
    en: 'These entries are not valid: {entries}',
  },
  'node.bootstrap.failed': {
    'zh-CN': '未能保存引导节点',
    'zh-TW': '未能儲存引導節點',
    en: 'Could not save the bootstrap nodes',
  },
  'node.relay.title': {
    'zh-CN': '盲中继（高级）',
    'zh-TW': '盲中繼（進階）',
    en: 'Blind relay (advanced)',
  },
  'node.relay.desc': {
    'zh-CN':
      '默认不使用中继。填写你运行或信任的盲中继公钥（64 位十六进制）后，本机网络无法打洞时连接经它转发。中继看不到消息和文件内容，但能看到双方 IP、公钥、连接时间和流量。留空即不使用。重启 App 后生效。',
    'zh-TW':
      '預設不使用中繼。填寫你運行或信任的盲中繼公鑰（64 位十六進位）後，本機網路無法打洞時連線經它轉發。中繼看不到訊息和檔案內容，但能看到雙方 IP、公鑰、連線時間和流量。留空即不使用。重新啟動 App 後生效。',
    en: 'No relay is used by default. Enter the public key (64 hex characters) of a blind relay you run or trust; when this network cannot hole punch, connections go through it. The relay cannot read messages or files, but sees both peers’ IP addresses, public keys, connection times and traffic volume. Leave empty for no relay. Takes effect after the app restarts.',
  },
  'node.relay.placeholder': {
    'zh-CN': '中继公钥',
    'zh-TW': '中繼公鑰',
    en: 'Relay public key',
  },
  'node.relay.invalid': {
    'zh-CN': '公钥须为 64 位十六进制',
    'zh-TW': '公鑰須為 64 位十六進位',
    en: 'The public key must be 64 hex characters',
  },
  'node.relay.failed': {
    'zh-CN': '未能保存中继',
    'zh-TW': '未能儲存中繼',
    en: 'Could not save the relay',
  },
  'node.account.certExpiring': {
    'zh-CN': '这台设备访问节点的授权将于 {time} 到期，点此重新登录续期。',
    'zh-TW': '這台裝置存取節點的授權將於 {time} 到期，點此重新登入續期。',
    en: "This device's access to the node ends at {time}. Tap to sign in again.",
  },
  'node.account.certExpired': {
    'zh-CN': '这台设备访问节点的授权已到期，点此重新登录。',
    'zh-TW': '這台裝置存取節點的授權已到期，點此重新登入。',
    en: "This device's access to the node has ended. Tap to sign in again.",
  },
  'node.account.passwordShort': {
    'zh-CN':
      '密码少于 18 个字符，账号可能被离线暴力破解。建议用一句诗或一句歌词作密码；你也可以忽略此提示继续使用。',
    'zh-TW':
      '密碼少於 18 個字元，帳號可能被離線暴力破解。建議用一句詩或一句歌詞作密碼；你也可以忽略此提示繼續使用。',
    en: 'This password is shorter than 18 characters, so the account could be cracked offline. A line of a poem or song works well. You can ignore this warning and continue.',
  },
  'connect.title': {
    'zh-CN': '连接节点',
    'zh-TW': '連接節點',
    en: 'Connect a node',
  },
  'connect.desc': {
    'zh-CN':
      '聊天和传文件都要通过一台 MostBox 节点。网页版需要连接已有的节点。',
    'zh-TW':
      '聊天和傳檔案都要透過一台 MostBox 節點。網頁版需要連接已有的節點。',
    en: 'Chat and file sharing run through a MostBox node. The web app connects to an existing node.',
  },
  'connect.descFiles': {
    'zh-CN': '传文件要通过一台 MostBox 节点。网页版需要连接已有的节点。',
    'zh-TW': '傳檔案要透過一台 MostBox 節點。網頁版需要連接已有的節點。',
    en: 'File sharing runs through a MostBox node. The web app connects to an existing node.',
  },
  'connect.status.connected': {
    'zh-CN': '已连接到',
    'zh-TW': '已連接到',
    en: 'Connected to',
  },
  'connect.status.disconnect': {
    'zh-CN': '断开连接',
    'zh-TW': '斷開連線',
    en: 'Disconnect',
  },
  'connect.status.disconnected': {
    'zh-CN': '还没有连接节点',
    'zh-TW': '還沒有連接節點',
    en: 'No node connected',
  },
  'connect.status.continue': {
    'zh-CN': '继续登录',
    'zh-TW': '繼續登入',
    en: 'Continue to sign in',
  },
  'connect.form.title': {
    'zh-CN': '输入节点信息',
    'zh-TW': '輸入節點資訊',
    en: 'Enter node details',
  },
  'connect.form.switchTitle': {
    'zh-CN': '切换到其他节点',
    'zh-TW': '切換到其他節點',
    en: 'Switch to another node',
  },
  'connect.form.urlLabel': {
    'zh-CN': '节点地址',
    'zh-TW': '節點位址',
    en: 'Node address',
  },
  'connect.form.urlHint': {
    'zh-CN': '域名或 IP，可以带端口',
    'zh-TW': '網域或 IP，可以帶連接埠',
    en: 'Domain or IP, with an optional port',
  },
  'connect.form.inviteLabel': {
    'zh-CN': '邀请码',
    'zh-TW': '邀請碼',
    en: 'Invite code',
  },
  'connect.form.inviteHint': {
    'zh-CN': '远程节点必须填写，向节点主人索取',
    'zh-TW': '遠端節點必須填寫，向節點主人索取',
    en: 'Required for remote nodes. Ask the node owner for one.',
  },
  'connect.form.submit': {
    'zh-CN': '连接',
    'zh-TW': '連接',
    en: 'Connect',
  },
  'connect.recent.title': {
    'zh-CN': '最近连接',
    'zh-TW': '最近連接',
    en: 'Recent nodes',
  },
  'connect.guide.title': {
    'zh-CN': '还没有节点？',
    'zh-TW': '還沒有節點？',
    en: 'No node yet?',
  },
  'connect.guide.desc': {
    'zh-CN':
      '节点是替你在 P2P 网络里收发消息和文件的设备。可以用下面任一方式获得：',
    'zh-TW':
      '節點是替你在 P2P 網路裡收發訊息和檔案的裝置。可以用下面任一方式取得：',
    en: 'A node is the device that sends and receives messages and files for you on the P2P network. Get one in any of these ways:',
  },
  'connect.guide.descFiles': {
    'zh-CN': '节点是替你在 P2P 网络里收发文件的设备。可以用下面任一方式获得：',
    'zh-TW': '節點是替你在 P2P 網路裡收發檔案的裝置。可以用下面任一方式取得：',
    en: 'A node is the device that sends and receives files for you on the P2P network. Get one in any of these ways:',
  },
  'connect.guide.friendTitle': {
    'zh-CN': '向朋友要',
    'zh-TW': '向朋友要',
    en: 'Ask a friend',
  },
  'connect.guide.friendDesc': {
    'zh-CN':
      '请已经运行 MostBox 节点的朋友给你节点地址和邀请码，填进上面的表单。',
    'zh-TW':
      '請已經執行 MostBox 節點的朋友給你節點位址和邀請碼，填進上面的表單。',
    en: 'Ask a friend who runs a MostBox node for its address and invite code, and enter them in the form above.',
  },
  'connect.guide.clientTitle': {
    'zh-CN': '安装客户端',
    'zh-TW': '安裝用戶端',
    en: 'Install the client',
  },
  'connect.guide.clientDesc': {
    'zh-CN':
      '桌面客户端和手机 APP 自带节点，安装后直接使用，不需要连接别人的节点。',
    'zh-TW':
      '桌面用戶端和手機 APP 內建節點，安裝後直接使用，不需要連接別人的節點。',
    en: 'The desktop client and mobile app include their own node. Install one and use it directly, with no need to connect to someone else’s node.',
  },
  'connect.guide.clientAction': {
    'zh-CN': '下载客户端',
    'zh-TW': '下載用戶端',
    en: 'Download the client',
  },
  'connect.guide.selfHostTitle': {
    'zh-CN': '自己部署',
    'zh-TW': '自己部署',
    en: 'Run your own',
  },
  'connect.guide.selfHostDesc': {
    'zh-CN':
      '在云服务器或 NAS 上运行 npx most-box@latest 或 Docker 镜像，设置邀请码后就能连接。',
    'zh-TW':
      '在雲端伺服器或 NAS 上執行 npx most-box@latest 或 Docker 映像，設定邀請碼後就能連接。',
    en: 'Run npx most-box@latest or the Docker image on a cloud server or NAS, set an invite code, then connect to it.',
  },
  'connect.guide.selfHostAction': {
    'zh-CN': '查看部署方式',
    'zh-TW': '查看部署方式',
    en: 'See deployment options',
  },
  'node.login.changeNode': {
    'zh-CN': '更换节点',
    'zh-TW': '更換節點',
    en: 'Change node',
  },
  'node.login.desc': {
    'zh-CN': '用户名和密码在这台设备上算出你的账号，密码不会发给节点。',
    'zh-TW': '使用者名稱和密碼在這台裝置上算出你的帳號，密碼不會傳給節點。',
    en: 'Your username and password produce your account on this device. The password is never sent to the node.',
  },
  'node.login.accountTitle': {
    'zh-CN': '账号',
    'zh-TW': '帳號',
    en: 'Account',
  },
  'node.login.passwordHint': {
    'zh-CN': '同一用户名和密码在任何设备上都会登录同一个账号。',
    'zh-TW': '同一使用者名稱和密碼在任何裝置上都會登入同一個帳號。',
    en: 'The same username and password sign in to the same account on any device.',
  },
  'node.login.previewLabel': {
    'zh-CN': '将登录的账号',
    'zh-TW': '將登入的帳號',
    en: 'Account to sign in',
  },
  'node.login.previewPending': {
    'zh-CN': '填好后点“下一步”，先看头像和地址。',
    'zh-TW': '填好後點「下一步」，先看頭像和地址。',
    en: 'Fill in both, then tap Next to see the avatar and address first.',
  },
  'node.login.previewHint': {
    'zh-CN': '确认是你的账号再登录。地址不对，说明用户名或密码输错了。',
    'zh-TW': '確認是你的帳號再登入。地址不對，表示使用者名稱或密碼輸錯了。',
    en: 'Check that this is your account before signing in. A different address means a typo in the username or password.',
  },
  'node.login.next': {
    'zh-CN': '下一步',
    'zh-TW': '下一步',
    en: 'Next',
  },
  'node.login.showPassword': {
    'zh-CN': '显示密码',
    'zh-TW': '顯示密碼',
    en: 'Show password',
  },
  'node.login.hidePassword': {
    'zh-CN': '隐藏密码',
    'zh-TW': '隱藏密碼',
    en: 'Hide password',
  },
  'node.login.credentialsRequired': {
    'zh-CN': '请输入用户名和密码',
    'zh-TW': '請輸入使用者名稱和密碼',
    en: 'Enter a username and password',
  },
  'node.account.signIn': {
    'zh-CN': '登录',
    'zh-TW': '登入',
    en: 'Sign in',
  },
  'node.account.signingIn': {
    'zh-CN': '正在登录',
    'zh-TW': '正在登入',
    en: 'Signing in',
  },
  'node.sync.title': {
    'zh-CN': '账号同步',
    'zh-TW': '帳號同步',
    en: 'Account sync',
  },
  'node.sync.desc': {
    'zh-CN':
      '登录同一账号的设备会自动同步群、资料和文件列表。换设备时，只要还有一台旧设备在线，登录就能恢复。',
    'zh-TW':
      '登入同一帳號的裝置會自動同步群、資料和檔案列表。換裝置時，只要還有一台舊裝置在線，登入就能恢復。',
    en: 'Devices signed in to the same account keep groups, profile and file list in sync. On a new device, sign in while any old device is online to get everything back.',
  },
  'node.sync.descFiles': {
    'zh-CN':
      '登录同一账号的设备会自动同步文件列表和快传。换设备时，只要还有一台旧设备在线，登录就能恢复。',
    'zh-TW':
      '登入同一帳號的裝置會自動同步檔案列表和快傳。換裝置時，只要還有一台舊裝置在線，登入就能恢復。',
    en: 'Devices signed in to the same account keep the file list and Quick send in sync. On a new device, sign in while any old device is online to get everything back.',
  },
  'node.sync.devices': {
    'zh-CN': '已同步 {count} 台设备',
    'zh-TW': '已同步 {count} 台裝置',
    en: 'Devices synced: {count}',
  },
  'node.sync.onlyDevice': {
    'zh-CN': '目前只有这一台设备。它丢失后数据无法找回，建议再登录一台设备。',
    'zh-TW': '目前只有這一台裝置。它遺失後資料無法找回，建議再登入一台裝置。',
    en: 'This is your only device. If you lose it, your data cannot be recovered. Sign in on another device too.',
  },
  'node.sync.keepAll': {
    'zh-CN': '在这台设备上保存我的全部文件',
    'zh-TW': '在這台裝置上保存我的全部檔案',
    en: 'Keep all my files on this device',
  },
  'node.sync.keepAllDesc': {
    'zh-CN': '自动下载文件列表里的全部文件并做种，其他设备丢失时文件仍在这里。',
    'zh-TW': '自動下載檔案列表裡的全部檔案並做種，其他裝置遺失時檔案仍在這裡。',
    en: 'Downloads and seeds every file in your list, so your files survive losing another device.',
  },
  'node.sync.missingFiles': {
    'zh-CN': '还有 {count} 个文件未保存到本机，有在线种子时会自动下载',
    'zh-TW': '還有 {count} 個檔案未保存到本機，有在線種子時會自動下載',
    en: '{count} files not on this device yet; they download when a seed is online',
  },
  'node.account.signOut': {
    'zh-CN': '退出登录',
    'zh-TW': '登出',
    en: 'Sign out',
  },
  'node.account.signingOut': {
    'zh-CN': '正在退出登录',
    'zh-TW': '正在登出',
    en: 'Signing out',
  },
  'node.account.signOutConfirmTitle': {
    'zh-CN': '退出登录？',
    'zh-TW': '登出？',
    en: 'Sign out?',
  },
  'node.account.signOutConfirmBody': {
    'zh-CN': '退出后会换成新的游客身份，看不到此账号的数据。',
    'zh-TW': '登出後會換成新的遊客身分，看不到此帳號的資料。',
    en: 'You continue as a new guest and no longer see this account’s data.',
  },
  'node.account.required': {
    'zh-CN': '登录后可使用远程文件',
    'zh-TW': '登入後可使用遠端檔案',
    en: 'Sign in to use remote files',
  },
  'files.search.a11y': {
    'zh-CN': '搜索文件',
    'zh-TW': '搜尋檔案',
    en: 'Search files',
  },
  'files.search.placeholder': {
    'zh-CN': '搜索名称或 CID',
    'zh-TW': '搜尋名稱或 CID',
    en: 'Search name or CID',
  },
  'files.search.clear': {
    'zh-CN': '清除文件搜索',
    'zh-TW': '清除檔案搜尋',
    en: 'Clear file search',
  },
  'files.section.library': {
    'zh-CN': '文件库',
    'zh-TW': '檔案庫',
    en: 'File library',
  },
  'files.folder.type': {
    'zh-CN': '文件夹',
    'zh-TW': '資料夾',
    en: 'Folder',
  },
  'files.folder.openHint': {
    'zh-CN': '进入文件夹',
    'zh-TW': '進入資料夾',
    en: 'Open folder',
  },
  'files.folder.shareLabel': {
    'zh-CN': '分享文件夹 {name}',
    'zh-TW': '分享資料夾 {name}',
    en: 'Share folder {name}',
  },
  'files.folder.shareDetailsLabel': {
    'zh-CN': '管理文件夹 {name} 的分享',
    'zh-TW': '管理資料夾 {name} 的分享',
    en: 'Manage the share for folder {name}',
  },
  'files.folder.shared': {
    'zh-CN': '文件夹分享链接已复制',
    'zh-TW': '資料夾分享連結已複製',
    en: 'Folder share link copied',
  },
  'files.folder.shareFailedTitle': {
    'zh-CN': '无法分享文件夹',
    'zh-TW': '無法分享資料夾',
    en: 'Could not share folder',
  },
  'files.folder.shareRequiresLocalFiles': {
    'zh-CN': '文件夹中有尚未下载到远程节点本机的文件，请先下载后再分享。',
    'zh-TW': '資料夾中有尚未下載到遠端節點本機的檔案，請先下載後再分享。',
    en: 'Download every file in this folder to the remote node before sharing it.',
  },
  'files.folder.shareEmpty': {
    'zh-CN': '这个文件夹里没有可分享的本地文件。',
    'zh-TW': '這個資料夾裡沒有可分享的本機檔案。',
    en: 'This folder has no local files to share.',
  },
  'files.folder.shareNotHeld': {
    'zh-CN': '文件夹中有本机还没有的文件，请先下载后再分享。',
    'zh-TW': '資料夾中有本機還沒有的檔案，請先下載後再分享。',
    en: 'Some files in this folder are not on this device. Download them before sharing it.',
  },
  'files.folder.shareAlreadyListed': {
    'zh-CN': '文件库里已有内容相同的文件夹，请分享那一个。',
    'zh-TW': '檔案庫裡已有內容相同的資料夾，請分享那一個。',
    en: 'A folder with the same content is already in the file library. Share that one.',
  },
  'files.folder.sharing': {
    'zh-CN': '正在准备分享…',
    'zh-TW': '正在準備分享…',
    en: 'Preparing to share…',
  },
  'files.folder.unshareTitle': {
    'zh-CN': '停止分享文件夹',
    'zh-TW': '停止分享資料夾',
    en: 'Stop sharing folder',
  },
  'files.folder.unshareBody': {
    'zh-CN':
      '将停止分享 {fileName}，里面的文件会保留。如果其他设备仍在分享，链接还能打开。',
    'zh-TW':
      '將停止分享 {fileName}，裡面的檔案會保留。如果其他裝置仍在分享，連結還能開啟。',
    en: 'This stops sharing {fileName}. Its files are kept. The link still opens while another device shares it.',
  },
  'files.folder.unshared': {
    'zh-CN': '已停止分享文件夹',
    'zh-TW': '已停止分享資料夾',
    en: 'Folder is no longer shared',
  },
  'files.collection.meta': {
    'zh-CN': '{count} 个文件 · {size}',
    'zh-TW': '{count} 個檔案 · {size}',
    en: '{count} files · {size}',
  },
  'files.filter.all': {
    'zh-CN': '全部',
    'zh-TW': '全部',
    en: 'All',
  },
  'files.filter.active': {
    'zh-CN': '做种中',
    'zh-TW': '做種中',
    en: 'Seeding',
  },
  'files.filter.attention': {
    'zh-CN': '需处理',
    'zh-TW': '需處理',
    en: 'Attention',
  },
  'files.details.hint': {
    'zh-CN': '打开文件详情和操作',
    'zh-TW': '開啟檔案詳情和操作',
    en: 'Open file details and actions',
  },
  'files.details.peers': {
    'zh-CN': '{count} 个节点',
    'zh-TW': '{count} 個節點',
    en: '{count} peers',
  },
  'files.details.peers.one': {
    'zh-CN': '{count} 个节点',
    'zh-TW': '{count} 個節點',
    en: '{count} peer',
  },
  'files.details.path': {
    'zh-CN': '路径',
    'zh-TW': '路徑',
    en: 'Path',
  },
  'files.action.open': {
    'zh-CN': '打开',
    'zh-TW': '開啟',
    en: 'Open',
  },
  'files.action.downloadToLibrary': {
    'zh-CN': '下载到文件库',
    'zh-TW': '下載到檔案庫',
    en: 'Download to file library',
  },
  'files.empty.searchTitle': {
    'zh-CN': '没有匹配的文件',
    'zh-TW': '沒有符合的檔案',
    en: 'No matching files',
  },
  'files.empty.searchBody': {
    'zh-CN': '调整搜索内容或筛选条件。',
    'zh-TW': '調整搜尋內容或篩選條件。',
    en: 'Change the search or filter.',
  },
  'files.empty.libraryTitle': {
    'zh-CN': '文件库暂无文件',
    'zh-TW': '檔案庫暫無檔案',
    en: 'No files in the library',
  },
  'files.empty.libraryBody': {
    'zh-CN': '发布或下载文件后会显示在这里。',
    'zh-TW': '發佈或下載檔案後會顯示在這裡。',
    en: 'Published and downloaded files appear here.',
  },
  'transfers.view.active': {
    'zh-CN': '进行中',
    'zh-TW': '進行中',
    en: 'Active',
  },
  'transfers.view.completed': {
    'zh-CN': '已完成',
    'zh-TW': '已完成',
    en: 'Completed',
  },
  'transfers.view.failed': {
    'zh-CN': '失败',
    'zh-TW': '失敗',
    en: 'Failed',
  },
  'transfers.summary.title': {
    'zh-CN': '传输队列',
    'zh-TW': '傳輸佇列',
    en: 'Transfer queue',
  },
  'transfers.summary.body': {
    'zh-CN': '进行中 {active} · 已完成 {completed} · 失败 {failed}',
    'zh-TW': '進行中 {active} · 已完成 {completed} · 失敗 {failed}',
    en: '{active} active · {completed} completed · {failed} failed',
  },
  'transfers.background.waiting': {
    'zh-CN': '应用进入后台后，本机节点会暂停传输；返回应用即可继续。',
    'zh-TW': '應用程式進入背景後，本機節點會暫停傳輸；返回應用程式即可繼續。',
    en: 'Local transfers wait while the app is in the background. Return to continue.',
  },
  'transfers.background.running': {
    'zh-CN': '远程节点正在后台继续传输。',
    'zh-TW': '遠端節點正在背景繼續傳輸。',
    en: 'The remote node is continuing transfers in the background.',
  },
  'transfers.cancel': {
    'zh-CN': '取消下载',
    'zh-TW': '取消下載',
    en: 'Cancel download',
  },
  'transfers.receivedBytes': {
    'zh-CN': '已接收 {completed} / {total}',
    'zh-TW': '已接收 {completed} / {total}',
    en: 'Received {completed} / {total}',
  },
  'transfers.cancelling': {
    'zh-CN': '正在取消',
    'zh-TW': '正在取消',
    en: 'Cancelling',
  },
  'transfers.openFile': {
    'zh-CN': '点击查看文件详情',
    'zh-TW': '點擊查看檔案詳情',
    en: 'Tap to view file details',
  },
  'transfers.empty.activeTitle': {
    'zh-CN': '当前没有传输',
    'zh-TW': '目前沒有傳輸',
    en: 'No active transfers',
  },
  'transfers.empty.activeBody': {
    'zh-CN': '新的发布和下载任务会显示在这里。',
    'zh-TW': '新的發佈和下載任務會顯示在這裡。',
    en: 'New publishes and downloads will appear here.',
  },
  'transfers.empty.completedTitle': {
    'zh-CN': '还没有完成记录',
    'zh-TW': '尚無完成記錄',
    en: 'No completed transfers',
  },
  'transfers.empty.completedBody': {
    'zh-CN': '校验完成的发布和下载会保留在这里。',
    'zh-TW': '驗證完成的發佈和下載會保留在這裡。',
    en: 'Verified publishes and downloads will remain here.',
  },
  'transfers.empty.failedTitle': {
    'zh-CN': '没有失败任务',
    'zh-TW': '沒有失敗任務',
    en: 'No failed transfers',
  },
  'transfers.empty.failedBody': {
    'zh-CN': '需要重试的任务会显示在这里。',
    'zh-TW': '需要重試的任務會顯示在這裡。',
    en: 'Transfers that need a retry will appear here.',
  },
} as const
