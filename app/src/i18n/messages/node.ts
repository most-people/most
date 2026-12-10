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
  'node.section.status': {
    'zh-CN': '节点状态',
    'zh-TW': '節點狀態',
    en: 'Node status',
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
  'node.section.seeding': {
    'zh-CN': '正在做种',
    'zh-TW': '正在做種',
    en: 'Seeding',
  },
  'node.fileCount': {
    'zh-CN': '{count} 个文件',
    'zh-TW': '{count} 個檔案',
    en: '{count} files',
  },
  'node.fileCount.one': {
    'zh-CN': '{count} 个文件',
    'zh-TW': '{count} 個檔案',
    en: '{count} file',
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
  'node.action.processing': {
    'zh-CN': '处理中',
    'zh-TW': '處理中',
    en: 'Processing',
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
  'node.section.activeTransfers': {
    'zh-CN': '进行中',
    'zh-TW': '進行中',
    en: 'In progress',
  },
  'node.taskCount': {
    'zh-CN': '{count} 个任务',
    'zh-TW': '{count} 個任務',
    en: '{count} tasks',
  },
  'node.taskCount.one': {
    'zh-CN': '{count} 个任务',
    'zh-TW': '{count} 個任務',
    en: '{count} task',
  },
  'node.empty.transfersTitle': {
    'zh-CN': '当前没有传输',
    'zh-TW': '目前沒有傳輸',
    en: 'No current transfers',
  },
  'node.empty.transfersBody': {
    'zh-CN': '新的发布和下载任务会显示在这里。',
    'zh-TW': '新的發佈和下載任務會顯示在這裡。',
    en: 'New publish and download tasks will appear here.',
  },
  'node.section.failedTransfers': {
    'zh-CN': '需要处理',
    'zh-TW': '需要處理',
    en: 'Needs attention',
  },
  'node.failedTaskCount': {
    'zh-CN': '{count} 个失败任务',
    'zh-TW': '{count} 個失敗任務',
    en: '{count} failed tasks',
  },
  'node.failedTaskCount.one': {
    'zh-CN': '{count} 个失败任务',
    'zh-TW': '{count} 個失敗任務',
    en: '{count} failed task',
  },
  'node.section.completedTransfers': {
    'zh-CN': '最近完成',
    'zh-TW': '最近完成',
    en: 'Recently completed',
  },
  'node.recordCount': {
    'zh-CN': '{count} 条记录',
    'zh-TW': '{count} 筆記錄',
    en: '{count} records',
  },
  'node.recordCount.one': {
    'zh-CN': '{count} 条记录',
    'zh-TW': '{count} 筆記錄',
    en: '{count} record',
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
  'node.diagnostics.emptyTitle': {
    'zh-CN': '日志为空',
    'zh-TW': '日誌為空',
    en: 'No log entries',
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
  'node.about.support': {
    'zh-CN': '问题反馈',
    'zh-TW': '問題回報',
    en: 'Support',
  },
  'node.account.deleteAccount': {
    'zh-CN': '删除账号与数据',
    'zh-TW': '刪除帳號與資料',
    en: 'Delete account and data',
  },
  'node.connection.title': {
    'zh-CN': '节点连接',
    'zh-TW': '節點連線',
    en: 'Node connection',
  },
  'node.connection.local': {
    'zh-CN': '本机节点',
    'zh-TW': '本機節點',
    en: 'Local node',
  },
  'node.connection.remote': {
    'zh-CN': '远程节点',
    'zh-TW': '遠端節點',
    en: 'Remote node',
  },
  'node.connection.manage': {
    'zh-CN': '管理连接',
    'zh-TW': '管理連線',
    en: 'Manage connection',
  },
  'node.connection.modalTitle': {
    'zh-CN': '连接节点',
    'zh-TW': '連線節點',
    en: 'Connect node',
  },
  'node.connection.url': {
    'zh-CN': '节点地址',
    'zh-TW': '節點地址',
    en: 'Node URL',
  },
  'node.connection.invite': {
    'zh-CN': '邀请码',
    'zh-TW': '邀請碼',
    en: 'Invite code',
  },
  'node.connection.connect': {
    'zh-CN': '连接远程节点',
    'zh-TW': '連線遠端節點',
    en: 'Connect remote node',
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
  'node.connection.pleaseWait': {
    'zh-CN': '请稍候，完成后会自动更新。',
    'zh-TW': '請稍候，完成後會自動更新。',
    en: 'Please wait. This screen will update when complete.',
  },
  'node.connection.history': {
    'zh-CN': '历史节点',
    'zh-TW': '歷史節點',
    en: 'Node history',
  },
  'node.connection.current': {
    'zh-CN': '当前',
    'zh-TW': '目前',
    en: 'Current',
  },
  'node.connection.fallback': {
    'zh-CN': '远程节点不可达，当前已回退到本机',
    'zh-TW': '遠端節點無法連線，目前已回退到本機',
    en: 'Remote node unavailable; using the local node',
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
  'node.account.signedOut': {
    'zh-CN': '未登录',
    'zh-TW': '未登入',
    en: 'Signed out',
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
  'node.backup.title': {
    'zh-CN': '备份与恢复',
    'zh-TW': '備份與恢復',
    en: 'Backup and restore',
  },
  'node.backup.desc': {
    'zh-CN':
      '备份当前节点上的频道和聊天记录。“导出备份”只保留文件链接、不含内容；需要文件内容时用“备份到文件夹”。备份用你的身份加密，恢复时需要同一用户名和密码；与网页版的备份文件通用。',
    'zh-TW':
      '備份目前節點上的頻道和聊天記錄。「匯出備份」只保留檔案連結、不含內容；需要檔案內容時用「備份到資料夾」。備份以你的身分加密，恢復時需要同一使用者名稱和密碼；與網頁版的備份檔案通用。',
    en: 'Back up the channels and chat history on the current node. "Export backup" keeps only file links, not contents; use "Back up to folder" to include contents. The backup is encrypted with your identity and needs the same username and password to restore. Web backups work here too.',
  },
  'node.backup.export': {
    'zh-CN': '导出备份',
    'zh-TW': '匯出備份',
    en: 'Export backup',
  },
  'node.backup.import': {
    'zh-CN': '从备份恢复',
    'zh-TW': '從備份恢復',
    en: 'Restore from backup',
  },
  'node.backup.exported': {
    'zh-CN':
      '已导出：{channels} 个频道、{entries} 条聊天记录、{files} 个文件链接（不含文件内容）',
    'zh-TW':
      '已匯出：{channels} 個頻道、{entries} 條聊天記錄、{files} 個檔案連結（不含檔案內容）',
    en: 'Exported {channels} channels, {entries} chat records and {files} file links (no file contents)',
  },
  'node.backup.imported': {
    'zh-CN':
      '已恢复：{verified} 条聊天记录校验通过，{rejected} 条校验失败未导入，{unrestored} 条未能在本机还原',
    'zh-TW':
      '已恢復：{verified} 條聊天記錄校驗通過，{rejected} 條校驗失敗未匯入，{unrestored} 條未能在本機還原',
    en: 'Restored: {verified} chat records verified, {rejected} failed verification and were skipped, {unrestored} could not be placed on this device',
  },
  'node.backup.exportFolder': {
    'zh-CN': '备份到文件夹（含文件内容）',
    'zh-TW': '備份到資料夾（含檔案內容）',
    en: 'Back up to folder (with file content)',
  },
  'node.backup.importFolder': {
    'zh-CN': '从文件夹恢复',
    'zh-TW': '從資料夾恢復',
    en: 'Restore from folder',
  },
  'node.backup.folderNote': {
    'zh-CN':
      '文件夹备份中的聊天记录已加密，文件内容原样保存、不加密，请妥善保管。恢复时文件逐个按 CID 校验，通过的会在当前节点开始做种。',
    'zh-TW':
      '資料夾備份中的聊天記錄已加密，檔案內容原樣保存、不加密，請妥善保管。恢復時檔案逐一按 CID 校驗，通過的會在目前節點開始做種。',
    en: 'In a folder backup the chat records are encrypted; file content is stored as is, without encryption. Keep the folder safe. On restore each file is checked against its CID and the ones that pass start seeding on the current node.',
  },
  'node.backup.exportedFolder': {
    'zh-CN':
      '已备份到文件夹：{channels} 个频道、{entries} 条聊天记录、{included} 个文件内容（{size}）；{skipped} 个文件本机没有内容，未包含',
    'zh-TW':
      '已備份到資料夾：{channels} 個頻道、{entries} 條聊天記錄、{included} 個檔案內容（{size}）；{skipped} 個檔案本機沒有內容，未包含',
    en: 'Backed up to folder: {channels} channels, {entries} chat records, {included} files with content ({size}); {skipped} files have no content here and were left out',
  },
  'node.backup.importedFiles': {
    'zh-CN':
      '文件内容：{restored} 个已恢复并开始做种，{present} 个本机已有，{rejected} 个校验失败或出错未保存，{missing} 个备份中没有',
    'zh-TW':
      '檔案內容：{restored} 個已恢復並開始做種，{present} 個本機已有，{rejected} 個校驗失敗或出錯未保存，{missing} 個備份中沒有',
    en: 'File content: {restored} restored and seeding, {present} already here, {rejected} failed verification or errored and were not saved, {missing} not in the backup',
  },
  'node.backup.snapshotInfo': {
    'zh-CN':
      '连接远程节点时，App 会定期在本机保存备份快照（未加密，仅存于 App 私有目录）。最近一次：{time}，来自 {node}，{channels} 个频道、{entries} 条聊天记录。',
    'zh-TW':
      '連接遠端節點時，App 會定期在本機保存備份快照（未加密，僅存於 App 私有目錄）。最近一次：{time}，來自 {node}，{channels} 個頻道、{entries} 條聊天記錄。',
    en: 'While connected to a remote node, the app regularly keeps a backup snapshot on this device (not encrypted, stored only in app-private storage). Latest: {time} from {node}, {channels} channels and {entries} chat records.',
  },
  'node.backup.restoreSnapshot': {
    'zh-CN': '用本机快照恢复到当前节点',
    'zh-TW': '用本機快照恢復到目前節點',
    en: 'Restore the device snapshot to the current node',
  },
  'node.backup.wrongPassword': {
    'zh-CN': '密码不正确',
    'zh-TW': '密碼不正確',
    en: 'Incorrect password',
  },
  'node.backup.decryptFailed': {
    'zh-CN': '无法解密这个文件：它不是当前身份的备份',
    'zh-TW': '無法解密這個檔案：它不是目前身分的備份',
    en: 'Cannot decrypt this file: it is not a backup for this identity',
  },
  'node.backup.shareUnavailable': {
    'zh-CN': '此设备无法分享文件',
    'zh-TW': '此裝置無法分享檔案',
    en: 'File sharing is not available on this device',
  },
  'node.backup.failed': {
    'zh-CN': '备份操作失败',
    'zh-TW': '備份操作失敗',
    en: 'Backup failed',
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
      '让登录同一账号的其他设备和节点同步显示名称、频道和文件记录，文件内容不会被同步。',
    'zh-TW':
      '讓登入同一帳號的其他裝置與節點同步顯示名稱、頻道和檔案記錄，檔案內容不會被同步。',
    en: 'Keep your display name, channels and file records in sync across devices and nodes. File content is never synced.',
  },
  'node.sync.automatic': {
    'zh-CN': '本机节点已自动开启同步。',
    'zh-TW': '本機節點已自動開啟同步。',
    en: 'Sync is on automatically for this local node.',
  },
  'node.sync.remoteOn': {
    'zh-CN': '已在此远程节点开启同步。',
    'zh-TW': '已在此遠端節點開啟同步。',
    en: 'Sync is on for this remote node.',
  },
  'node.sync.remoteWarning': {
    'zh-CN':
      '开启后，此节点会持有你的同步密钥，可以读取你的频道、资料和文件记录。仅在你信任该节点时开启。',
    'zh-TW':
      '開啟後，此節點會持有你的同步金鑰，可以讀取你的頻道、資料和檔案記錄。僅在你信任該節點時開啟。',
    en: 'When on, this node holds your sync key and can read your channels, profile and file records. Only enable it for a node you trust.',
  },
  'node.sync.devices': {
    'zh-CN': '已发现 {count} 个设备日志',
    'zh-TW': '已發現 {count} 個裝置日誌',
    en: '{count} device logs found',
  },
  'node.sync.enable': {
    'zh-CN': '在此节点开启同步',
    'zh-TW': '在此節點開啟同步',
    en: 'Turn on sync for this node',
  },
  'node.sync.disable': {
    'zh-CN': '关闭并移除同步密钥',
    'zh-TW': '關閉並移除同步金鑰',
    en: 'Turn off and remove the sync key',
  },
  'node.sync.error': {
    'zh-CN': '同步设置失败，请稍后重试',
    'zh-TW': '同步設定失敗，請稍後重試',
    en: 'Could not change sync settings. Try again.',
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
    'zh-CN': '退出远程节点账号？',
    'zh-TW': '登出遠端節點帳號？',
    en: 'Sign out of the remote node?',
  },
  'node.account.signOutConfirmBody': {
    'zh-CN': '退出后需要重新登录才能继续使用受保护的节点操作。',
    'zh-TW': '登出後需要重新登入才能繼續使用受保護的節點操作。',
    en: 'You will need to sign in again to use protected node operations.',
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
  'files.entryCount': {
    'zh-CN': '{count} 项',
    'zh-TW': '{count} 項',
    en: '{count} items',
  },
  'files.entryCount.one': {
    'zh-CN': '{count} 项',
    'zh-TW': '{count} 項',
    en: '{count} item',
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
