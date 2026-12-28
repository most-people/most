export const zhCNConnectionMessages = {
  'nodePassword.title': '这个节点设了管理密码',
  'nodePassword.desc':
    '主人输入管理密码即可使用并管理节点；家人朋友请打开主人发的邀请链接，或填写邀请码。',
  'nodePassword.label': '管理密码',
  'nodePassword.httpHint':
    '当前是 http 连接，不加密。只在你信任的局域网里输入密码；从外面访问请使用 https。',
  'nodePassword.submit': '登录',
  'nodePassword.signingIn': '正在登录…',
  'nodePassword.signOut': '退出管理',
  'nodePassword.error.wrong': '管理密码不对',
  'nodePassword.error.wait': '输错次数太多，请等一分钟再试',
  'nodePassword.error.failed': '登录失败，请检查网络后重试',
  'remote.title.connect': '连接远程节点',
  'remote.connecting': '连接中...',
  'remote.disconnect': '断开连接',
  'remote.history.switchTo': '切换到 {url}',
  'remote.error.invalidUrl': '请输入有效的节点地址',
  'remote.error.invite': '邀请码不对，请检查后重试',
  'remote.error.busy': '节点请求太频繁，请稍等一分钟再试',
  'remote.error.timeout': '连接节点超时，请检查网络后重试',
  'remote.error.http': '远程节点 HTTP 不可达，请检查地址',
  'remote.error.ws': '远程节点 WebSocket 不可达，请检查地址或代理配置',
  'remote.error.failed': '远程节点连接失败，请检查地址和邀请码',
  'remote.connected': '远程节点已连接',
  'remote.connectFailed': '远程节点连接失败',
  'remote.cleared': '已清除远程节点，优先使用本地节点',
  'connectModal.title': '连接节点',
  'connect.meta.title': '连接节点 | MostBox',
  'connect.checking': '正在检测节点…',
  'connect.hero.desc':
    '聊天和传文件都要通过一台 MostBox 节点。客户端自带节点，网页版需要连接已有的节点。',
  'connect.status.connected': '已连接到',
  'connect.status.disconnected': '还没有连接节点',
  'connect.status.redirectNote': '连接成功后会回到刚才的页面',
  'connect.status.continue': '继续',
  'connect.local.title': '这台设备上正在运行节点',
  'connect.local.action': '使用此节点',
  'connect.share.action': '分享给朋友',
  'connect.share.localDisabled':
    '本机节点只能在这台设备上访问，无法分享给朋友。部署到公网并设置邀请码后再分享。',
  'connect.share.unavailableTitle': '本地节点',
  'connect.share.gotIt': '知道了',
  'connect.invite.confirmTitle': '连接到这个节点？',
  'connect.invite.confirmDesc':
    '只连接你信任的节点。节点能看到你经它发送和接收的内容。',
  'connect.invite.confirmSync':
    '你已登录：连接后，你的账号会在这个节点上同步，包括群、文件列表和快传内容。',
  'connect.invite.confirm': '连接',
  'connect.disconnected': '已断开与当前节点的连接',
  'connect.share.title': '邀请链接',
  'connect.share.desc':
    '朋友打开链接或扫码就会自动连接这个节点，不用输入地址和邀请码。',
  'connect.share.copy': '复制链接',
  'connect.share.warning':
    '链接里带着邀请码，拿到它的人都能连接这个节点。只发给信任的人。',
  'connect.form.title': '输入节点信息',
  'connect.form.switchTitle': '切换到其他节点',
  'connect.form.url.label': '节点地址',
  'connect.form.url.hint': '域名或 IP，可以带端口',
  'connect.form.invite.label': '邀请码',
  'connect.form.invite.hint': '远程节点必须填写，向节点主人索取',
  'connect.form.submit': '连接',
  'connect.recent.title': '最近连接',
  'connect.recent.connect': '连接',
  'connect.guide.title': '还没有节点？',
  'connect.guide.desc':
    '节点是替你在 P2P 网络里收发消息和文件的设备。可以用下面任一方式获得：',
  'connect.guide.friend.title': '向朋友要',
  'connect.guide.friend.desc':
    '请已经运行 MostBox 节点的朋友发你一个邀请链接，打开就会自动连接；也可以要节点地址和邀请码，填进连接表单。邀请码由节点主人在「节点管理 → 设置」中设置。',
  'connect.guide.client.title': '安装客户端',
  'connect.guide.client.desc':
    '桌面客户端和手机 APP 自带节点，安装后直接使用，不需要连接别人的节点。',
  'connect.guide.client.action': '下载客户端',
  'connect.guide.selfHost.title': '自己部署',
  'connect.guide.selfHost.desc':
    '在云服务器或 NAS 上运行 npx most-box@latest 或 Docker 镜像，设置邀请码后可自己连接，也可以分享给朋友。',
  'connect.guide.selfHost.action': '查看部署方式',
  'account.signIn': '登录',
  'account.logout': '退出',
  'account.logoutTitle': '退出登录',
} as const

export const zhTWConnectionMessages = {
  'nodePassword.title': '這個節點設了管理密碼',
  'nodePassword.desc':
    '主人輸入管理密碼即可使用並管理節點；家人朋友請開啟主人發的邀請連結，或填寫邀請碼。',
  'nodePassword.label': '管理密碼',
  'nodePassword.httpHint':
    '目前是 http 連線，不加密。只在你信任的區域網路裡輸入密碼；從外面存取請使用 https。',
  'nodePassword.submit': '登入',
  'nodePassword.signingIn': '正在登入…',
  'nodePassword.signOut': '退出管理',
  'nodePassword.error.wrong': '管理密碼不對',
  'nodePassword.error.wait': '輸錯次數太多，請等一分鐘再試',
  'nodePassword.error.failed': '登入失敗，請檢查網路後重試',
  'remote.title.connect': '連線遠端節點',
  'remote.connecting': '連線中...',
  'remote.disconnect': '斷開連線',
  'remote.history.switchTo': '切換到 {url}',
  'remote.error.invalidUrl': '請輸入有效的節點地址',
  'remote.error.invite': '邀請碼不對，請檢查後重試',
  'remote.error.busy': '節點請求太頻繁，請稍等一分鐘再試',
  'remote.error.timeout': '連線節點逾時，請檢查網路後重試',
  'remote.error.http': '遠端節點 HTTP 不可達，請檢查地址',
  'remote.error.ws': '遠端節點 WebSocket 不可達，請檢查地址或代理設定',
  'remote.error.failed': '遠端節點連線失敗，請檢查地址和邀請碼',
  'remote.connected': '遠端節點已連線',
  'remote.connectFailed': '遠端節點連線失敗',
  'remote.cleared': '已清除遠端節點，優先使用本機節點',
  'connectModal.title': '連線節點',
  'connect.meta.title': '連線節點 | MostBox',
  'connect.checking': '正在檢測節點…',
  'connect.hero.desc':
    '聊天和傳檔案都要透過一台 MostBox 節點。用戶端內建節點，網頁版需要連線已有的節點。',
  'connect.status.connected': '已連線到',
  'connect.status.disconnected': '還沒有連線節點',
  'connect.status.redirectNote': '連線成功後會回到剛才的頁面',
  'connect.status.continue': '繼續',
  'connect.local.title': '這台裝置上正在執行節點',
  'connect.local.action': '使用此節點',
  'connect.share.action': '分享給朋友',
  'connect.share.localDisabled':
    '本機節點只能在這個裝置上存取，無法分享給朋友。部署到公網並設定邀請碼後再分享。',
  'connect.share.unavailableTitle': '本機節點',
  'connect.share.gotIt': '知道了',
  'connect.invite.confirmTitle': '連線到這個節點？',
  'connect.invite.confirmDesc':
    '只連線你信任的節點。節點能看到你經它傳送和接收的內容。',
  'connect.invite.confirmSync':
    '你已登入：連線後，你的帳號會在這個節點上同步，包括群、檔案列表和快傳內容。',
  'connect.invite.confirm': '連線',
  'connect.disconnected': '已中斷與目前節點的連線',
  'connect.share.title': '邀請連結',
  'connect.share.desc':
    '朋友打開連結或掃碼就會自動連線這個節點，不用輸入位址和邀請碼。',
  'connect.share.copy': '複製連結',
  'connect.share.warning':
    '連結裡帶著邀請碼，拿到它的人都能連線這個節點。只發給信任的人。',
  'connect.form.title': '輸入節點資訊',
  'connect.form.switchTitle': '切換到其他節點',
  'connect.form.url.label': '節點地址',
  'connect.form.url.hint': '網域或 IP，可以帶連接埠',
  'connect.form.invite.label': '邀請碼',
  'connect.form.invite.hint': '遠端節點必須填寫，向節點主人索取',
  'connect.form.submit': '連線',
  'connect.recent.title': '最近連線',
  'connect.recent.connect': '連線',
  'connect.guide.title': '還沒有節點？',
  'connect.guide.desc':
    '節點是替你在 P2P 網路裡收發訊息和檔案的裝置。可以用下面任一方式取得：',
  'connect.guide.friend.title': '向朋友要',
  'connect.guide.friend.desc':
    '請已經執行 MostBox 節點的朋友發你一個邀請連結，打開就會自動連線；也可以要節點位址和邀請碼，填進連線表單。邀請碼由節點主人在「節點管理 → 設定」中設定。',
  'connect.guide.client.title': '安裝用戶端',
  'connect.guide.client.desc':
    '桌面用戶端和手機 APP 內建節點，安裝後直接使用，不需要連線別人的節點。',
  'connect.guide.client.action': '下載用戶端',
  'connect.guide.selfHost.title': '自己部署',
  'connect.guide.selfHost.desc':
    '在雲端伺服器或 NAS 上執行 npx most-box@latest 或 Docker 映像，設定邀請碼後可自己連線，也可以分享給朋友。',
  'connect.guide.selfHost.action': '查看部署方式',
  'account.signIn': '登入',
  'account.logout': '退出',
  'account.logoutTitle': '登出',
} as const

export const enConnectionMessages = {
  'nodePassword.title': 'This node has an admin password',
  'nodePassword.desc':
    'The owner enters it to use and manage the node. Family and friends open the invite link the owner sent, or enter an invite code.',
  'nodePassword.label': 'Admin password',
  'nodePassword.httpHint':
    'This is an http connection, which is not encrypted. Enter the password only on a local network you trust; use https from outside.',
  'nodePassword.submit': 'Sign in',
  'nodePassword.signingIn': 'Signing in…',
  'nodePassword.signOut': 'Leave admin',
  'nodePassword.error.wrong': 'Wrong admin password',
  'nodePassword.error.wait':
    'Too many wrong attempts. Wait a minute and try again',
  'nodePassword.error.failed':
    'Could not sign in. Check the network and try again',
  'remote.title.connect': 'Connect remote node',
  'remote.connecting': 'Connecting...',
  'remote.disconnect': 'Disconnect',
  'remote.history.switchTo': 'Switch to {url}',
  'remote.error.invalidUrl': 'Please enter a valid node URL',
  'remote.error.invite': 'Wrong invite code. Check it and try again.',
  'remote.error.busy':
    'The node is getting too many requests. Wait a minute and try again.',
  'remote.error.timeout':
    'The node took too long to respond. Check your network and try again.',
  'remote.error.http': 'The remote node HTTP endpoint is unreachable',
  'remote.error.ws':
    'The remote node WebSocket endpoint is unreachable. Check the URL or proxy.',
  'remote.error.failed':
    'Remote node connection failed. Check the URL and invite code.',
  'remote.connected': 'Remote node connected',
  'remote.connectFailed': 'Remote node connection failed',
  'remote.cleared': 'Remote node cleared; local node will be preferred',
  'connectModal.title': 'Connect node',
  'connect.meta.title': 'Connect node | MostBox',
  'connect.checking': 'Checking for a node…',
  'connect.hero.desc':
    'Chat and file sharing run through a MostBox node. The clients include one; the web app connects to an existing node.',
  'connect.status.connected': 'Connected to',
  'connect.status.disconnected': 'No node connected',
  'connect.status.redirectNote':
    'You will go back to the previous page once connected',
  'connect.status.continue': 'Continue',
  'connect.local.title': 'A node is running on this device',
  'connect.local.action': 'Use this node',
  'connect.share.action': 'Share with a friend',
  'connect.share.localDisabled':
    'A local node is only reachable from this device and can’t be shared with friends. Deploy it publicly with an invite code to share it.',
  'connect.share.unavailableTitle': 'Local node',
  'connect.share.gotIt': 'Got it',
  'connect.invite.confirmTitle': 'Connect to this node?',
  'connect.invite.confirmDesc':
    'Only connect to nodes you trust. A node can see what you send and receive through it.',
  'connect.invite.confirmSync':
    'You are signed in: once connected, your account syncs on this node, including groups, the file list and quick send items.',
  'connect.invite.confirm': 'Connect',
  'connect.disconnected': 'Disconnected from the current node',
  'connect.share.title': 'Invite link',
  'connect.share.desc':
    'Your friend opens the link or scans the code and connects to this node, with no address or invite code to type.',
  'connect.share.copy': 'Copy link',
  'connect.share.warning':
    'The link contains the invite code: anyone who has it can connect to this node. Share it only with people you trust.',
  'connect.form.title': 'Enter node details',
  'connect.form.switchTitle': 'Switch to another node',
  'connect.form.url.label': 'Node address',
  'connect.form.url.hint': 'Domain or IP, with an optional port',
  'connect.form.invite.label': 'Invite code',
  'connect.form.invite.hint':
    'Required for remote nodes. Ask the node owner for one.',
  'connect.form.submit': 'Connect',
  'connect.recent.title': 'Recent nodes',
  'connect.recent.connect': 'Connect',
  'connect.guide.title': 'No node yet?',
  'connect.guide.desc':
    'A node is the device that sends and receives messages and files for you on the P2P network. Get one in any of these ways:',
  'connect.guide.friend.title': 'Ask a friend',
  'connect.guide.friend.desc':
    'Ask a friend who runs a MostBox node for an invite link: opening it connects you. Or ask for the address and invite code and enter them in the form. The node owner sets invite codes in Node admin → Settings.',
  'connect.guide.client.title': 'Install the client',
  'connect.guide.client.desc':
    'The desktop client and mobile app include their own node. Install one and use it directly, with no need to connect to someone else’s node.',
  'connect.guide.client.action': 'Download the client',
  'connect.guide.selfHost.title': 'Run your own',
  'connect.guide.selfHost.desc':
    'Run npx most-box@latest or the Docker image on a cloud server or NAS. Set an invite code, then connect to it yourself or share it with friends.',
  'connect.guide.selfHost.action': 'See deployment options',
  'account.signIn': 'Sign in',
  'account.logout': 'Sign out',
  'account.logoutTitle': 'Sign out',
} as const
