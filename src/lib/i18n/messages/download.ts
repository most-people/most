export const zhCNDownloadMessages = {
  'download.meta.title': '下载与部署 MostBox',
  'download.meta.desc':
    '下载 MostBox 客户端，或通过 npm、Docker 在本机、服务器和 NAS 部署完整 P2P 节点',
  'download.hero.title': '下载与部署 MostBox',
  'download.hero.desc':
    '选择适合当前设备的客户端，或通过 npm、Docker 在本机、服务器和 NAS 运行完整节点。Web 端只连接已有 MostBox 节点。',
  'download.platforms.title': '选择你的平台',
  'download.deployment.title': '部署完整节点',
  'download.deployment.desc':
    '桌面客户端适合日常使用；npm 和 Docker 适合开发、自托管、远程服务器与长期在线的 NAS。',
  'download.deployment.desktop.title': '桌面客户端',
  'download.deployment.desktop.tag': 'Windows / macOS / Linux',
  'download.deployment.desktop.desc':
    '安装后直接获得本地节点、管理界面、文件分享、CID 校验和持续做种能力，无需单独安装 Node.js。',
  'download.deployment.desktop.action': '选择安装包',
  'download.deployment.npm.title': 'npm / CLI',
  'download.deployment.npm.tag': 'Node.js >= 22.12',
  'download.deployment.npm.desc':
    '适合开发机、远程服务器或临时启动完整节点；默认监听本机 1976 端口。',
  'download.deployment.npm.action': '查看 npm 包',
  'download.deployment.docker.title': 'Docker / NAS',
  'download.deployment.docker.tag': 'Linux x64',
  'download.deployment.docker.desc':
    '使用官方 GHCR 镜像和持久化 /data 卷，适合飞牛 OS、NAS 与长期在线的 Linux 节点。',
  'download.deployment.docker.action': '查看 Compose 部署',
  'download.comparison.title': 'Web 端 vs 完整节点',
  'download.comparison.feature': '功能',
  'download.comparison.web': 'Web 端',
  'download.comparison.desktop': '完整节点',
  'download.comparison.node': '节点能力',
  'download.comparison.fileSharing': 'P2P 文件分享',
  'download.comparison.verification': '下载校验',
  'download.comparison.seeding': '持续做种',
  'download.comparison.largeFiles': '大文件传输',
  'download.comparison.webConnectsNode': '连接已有节点',
  'download.comparison.webDependsNode': '依赖所连节点',
  'download.comparison.desktopBuiltinNode': '本机运行 P2P 节点',
  'download.comparison.desktopFull': '完整支持',
  'download.comparison.desktopDefaultOn': '默认开启',
  'download.comparison.desktop10gb': '10GB 上限内',
  'download.source.label': '下载来源',
  'download.source.r2Mirror': 'Cloudflare R2 高速镜像',
  'download.source.loading': '正在获取 Cloudflare R2 高速镜像。',
  'download.source.ready':
    '当前版本 {version}，可切换 Cloudflare R2 或 GitHub Releases 下载。',
  'download.source.fallback':
    '无法获取高速镜像信息，已切换到 GitHub Releases 备用下载。',
  'download.platform.windows.desc': 'Windows 10 或更高版本',
  'download.platform.macos.desc': 'macOS 12 Monterey 或更高版本',
  'download.platform.linux.desc': 'Ubuntu 20.04+ / Debian 11+ / 其他主流发行版',
  'download.platform.source': '来源',
  'download.platform.size': '大小',
  'download.platform.action': '下载 {ext}',
  'download.platform.arch.macArm64': 'Apple 芯片',
  'download.platform.arch.macX64': 'Intel 芯片',
  'download.platform.arch.x64': 'Intel / AMD 处理器',
  'download.platform.arch.arm64': 'ARM 处理器',
  'download.platform.currentSystem': '当前系统',
  'download.platform.recommended': '推荐下载',
  'download.platform.otherPlatforms': '更多下载',
  'download.platform.chooseApp': '选择 App',
  'download.platform.ios.chooseDesc':
    'MostBox 面向海外 App Store；中国大陆版「墨盒」即将上架。',
  'download.platform.android.chooseDesc':
    'MostBox 已在 Google Play 上架；中国大陆版「墨盒」即将在国内应用商店上架。',
  'download.platform.inkboxSoon': '墨盒（即将上架）',
  'download.platform.chooseArch': '选择 {platform} 版本',
  'download.platform.macChipHint':
    'Apple 芯片版不能在 Intel Mac 上运行。不确定时，点左上角苹果菜单 →「关于本机」，查看“芯片”或“处理器”一栏。',
  'download.platform.windowsArchHint':
    '大多数电脑选 Intel / AMD。不确定时，打开「设置 → 系统 → 系统信息」，看“系统类型”：写着“基于 ARM 的处理器”才选 ARM。',
  'download.platform.linuxArchHint':
    '大多数电脑选 Intel / AMD；树莓派等设备选 ARM。不确定时，在终端运行 uname -m：显示 aarch64 选 ARM，显示 x86_64 选 Intel / AMD。',
  'download.platform.storeAction': '前往 {store}',
  'download.platform.unavailable': '暂无',
  'download.platform.unmatchedDesc':
    '未能可靠识别当前设备，请从下方手动选择可用客户端。',
  'download.platform.unavailableDesc':
    '当前设备暂无可用安装包，请从下方查看其他平台。',
  'download.platform.ios.name': 'iOS',
  'download.platform.ios.desc': '已在 App Store 上架，中国大陆区暂未上架。',
  'download.platform.android.name': '安卓',
  'download.platform.android.desc':
    '已在 Google Play 上架，中国大陆应用商店版本仍在准备中。',
} as const

export const zhTWDownloadMessages = {
  'download.meta.title': '下載與部署 MostBox',
  'download.meta.desc':
    '下載 MostBox 用戶端，或透過 npm、Docker 在本機、伺服器和 NAS 部署完整 P2P 節點',
  'download.hero.title': '下載與部署 MostBox',
  'download.hero.desc':
    '選擇適合目前裝置的用戶端，或透過 npm、Docker 在本機、伺服器和 NAS 執行完整節點。Web 端只連線已有 MostBox 節點。',
  'download.platforms.title': '選擇你的平臺',
  'download.deployment.title': '部署完整節點',
  'download.deployment.desc':
    '桌面用戶端適合日常使用；npm 和 Docker 適合開發、自託管、遠端伺服器與長期在線的 NAS。',
  'download.deployment.desktop.title': '桌面用戶端',
  'download.deployment.desktop.tag': 'Windows / macOS / Linux',
  'download.deployment.desktop.desc':
    '安裝後直接獲得本機節點、管理介面、檔案分享、CID 校驗和持續做種能力，無需另外安裝 Node.js。',
  'download.deployment.desktop.action': '選擇安裝包',
  'download.deployment.npm.title': 'npm / CLI',
  'download.deployment.npm.tag': 'Node.js >= 22.12',
  'download.deployment.npm.desc':
    '適合開發機、遠端伺服器或臨時啟動完整節點；預設監聽本機 1976 連接埠。',
  'download.deployment.npm.action': '查看 npm 套件',
  'download.deployment.docker.title': 'Docker / NAS',
  'download.deployment.docker.tag': 'Linux x64',
  'download.deployment.docker.desc':
    '使用官方 GHCR 映像和持久化 /data 儲存卷，適合飛牛 OS、NAS 與長期在線的 Linux 節點。',
  'download.deployment.docker.action': '查看 Compose 部署',
  'download.comparison.title': 'Web 端 vs 完整節點',
  'download.comparison.feature': '功能',
  'download.comparison.web': 'Web 端',
  'download.comparison.desktop': '完整節點',
  'download.comparison.node': '節點能力',
  'download.comparison.fileSharing': 'P2P 檔案分享',
  'download.comparison.verification': '下載校驗',
  'download.comparison.seeding': '持續做種',
  'download.comparison.largeFiles': '大檔案傳輸',
  'download.comparison.webConnectsNode': '連線已有節點',
  'download.comparison.webDependsNode': '依賴所連節點',
  'download.comparison.desktopBuiltinNode': '本機執行 P2P 節點',
  'download.comparison.desktopFull': '完整支援',
  'download.comparison.desktopDefaultOn': '預設開啟',
  'download.comparison.desktop10gb': '10GB 上限內',
  'download.source.label': '下載來源',
  'download.source.r2Mirror': 'Cloudflare R2 高速映象',
  'download.source.loading': '正在取得 Cloudflare R2 高速映象。',
  'download.source.ready':
    '當前版本 {version}，可切換 Cloudflare R2 或 GitHub Releases 下載。',
  'download.source.fallback':
    '無法取得高速映象資訊，已切換到 GitHub Releases 備用下載。',
  'download.platform.windows.desc': 'Windows 10 或更高版本',
  'download.platform.macos.desc': 'macOS 12 Monterey 或更高版本',
  'download.platform.linux.desc': 'Ubuntu 20.04+ / Debian 11+ / 其他主流發行版',
  'download.platform.source': '來源',
  'download.platform.size': '大小',
  'download.platform.action': '下載 {ext}',
  'download.platform.arch.macArm64': 'Apple 晶片',
  'download.platform.arch.macX64': 'Intel 晶片',
  'download.platform.arch.x64': 'Intel / AMD 處理器',
  'download.platform.arch.arm64': 'ARM 處理器',
  'download.platform.currentSystem': '當前系統',
  'download.platform.recommended': '推薦下載',
  'download.platform.otherPlatforms': '更多下載',
  'download.platform.chooseApp': '選擇 App',
  'download.platform.ios.chooseDesc':
    'MostBox 面向海外 App Store；中國大陸版「墨盒」即將上架。',
  'download.platform.android.chooseDesc':
    'MostBox 已在 Google Play 上架；中國大陸版「墨盒」即將在大陸應用商店上架。',
  'download.platform.inkboxSoon': '墨盒（即將上架）',
  'download.platform.chooseArch': '選擇 {platform} 版本',
  'download.platform.macChipHint':
    'Apple 晶片版不能在 Intel Mac 上執行。不確定時，點左上角蘋果選單 →「關於這台 Mac」，查看「晶片」或「處理器」一欄。',
  'download.platform.windowsArchHint':
    '大多數電腦選 Intel / AMD。不確定時，打開「設定 → 系統 → 關於」，看「系統類型」：寫著「ARM 型處理器」才選 ARM。',
  'download.platform.linuxArchHint':
    '大多數電腦選 Intel / AMD；樹莓派等裝置選 ARM。不確定時，在終端機執行 uname -m：顯示 aarch64 選 ARM，顯示 x86_64 選 Intel / AMD。',
  'download.platform.storeAction': '前往 {store}',
  'download.platform.unavailable': '暫無',
  'download.platform.unmatchedDesc':
    '未能可靠識別目前裝置，請從下方手動選擇可用用戶端。',
  'download.platform.unavailableDesc':
    '目前裝置暫無可用安裝包，請從下方查看其他平臺。',
  'download.platform.ios.name': 'iOS',
  'download.platform.ios.desc': '已在 App Store 上架，中國大陸區暫未上架。',
  'download.platform.android.name': 'Android',
  'download.platform.android.desc':
    '已在 Google Play 上架，中國大陸應用商店版本仍在準備中。',
} as const

export const enDownloadMessages = {
  'download.meta.title': 'Download and deploy MostBox',
  'download.meta.desc':
    'Download a MostBox client or deploy a full P2P node with npm or Docker on a computer, server, or NAS.',
  'download.hero.title': 'Download and deploy MostBox',
  'download.hero.desc':
    'Choose a client for this device, or run a full node with npm or Docker on a computer, server, or NAS. The Web entry only connects to existing MostBox nodes.',
  'download.platforms.title': 'Choose your platform',
  'download.deployment.title': 'Deploy a full node',
  'download.deployment.desc':
    'The desktop client is best for daily use. npm and Docker cover development, self-hosting, remote servers, and always-on NAS devices.',
  'download.deployment.desktop.title': 'Desktop client',
  'download.deployment.desktop.tag': 'Windows / macOS / Linux',
  'download.deployment.desktop.desc':
    'Install a local node, management UI, file sharing, CID verification, and continuous seeding without installing Node.js separately.',
  'download.deployment.desktop.action': 'Choose an installer',
  'download.deployment.npm.title': 'npm / CLI',
  'download.deployment.npm.tag': 'Node.js >= 22.12',
  'download.deployment.npm.desc':
    'Run a full node on a development machine or remote server, or start one temporarily. It listens locally on port 1976 by default.',
  'download.deployment.npm.action': 'View npm package',
  'download.deployment.docker.title': 'Docker / NAS',
  'download.deployment.docker.tag': 'Linux x64',
  'download.deployment.docker.desc':
    'Use the official GHCR image with a persistent /data volume for FNOS, NAS devices, and always-on Linux nodes.',
  'download.deployment.docker.action': 'View Compose setup',
  'download.comparison.title': 'Web vs full node',
  'download.comparison.feature': 'Feature',
  'download.comparison.web': 'Web',
  'download.comparison.desktop': 'Full node',
  'download.comparison.node': 'Node capability',
  'download.comparison.fileSharing': 'P2P file sharing',
  'download.comparison.verification': 'Download verification',
  'download.comparison.seeding': 'Continuous seeding',
  'download.comparison.largeFiles': 'Large file transfer',
  'download.comparison.webConnectsNode': 'Connects to existing nodes',
  'download.comparison.webDependsNode': 'Depends on the connected node',
  'download.comparison.desktopBuiltinNode': 'Runs a local P2P node',
  'download.comparison.desktopFull': 'Fully supported',
  'download.comparison.desktopDefaultOn': 'On by default',
  'download.comparison.desktop10gb': 'Within the 10GB limit',
  'download.source.label': 'Download source',
  'download.source.r2Mirror': 'Cloudflare R2 mirror',
  'download.source.loading': 'Fetching the Cloudflare R2 mirror.',
  'download.source.ready':
    'Current version {version}. You can switch between Cloudflare R2 and GitHub Releases.',
  'download.source.fallback':
    'Mirror information is unavailable, so GitHub Releases is selected as fallback.',
  'download.platform.windows.desc': 'Windows 10 or later',
  'download.platform.macos.desc': 'macOS 12 Monterey or later',
  'download.platform.linux.desc':
    'Ubuntu 20.04+ / Debian 11+ / other mainstream distributions',
  'download.platform.source': 'Source',
  'download.platform.size': 'Size',
  'download.platform.action': 'Download {ext}',
  'download.platform.arch.macArm64': 'Apple chip',
  'download.platform.arch.macX64': 'Intel chip',
  'download.platform.arch.x64': 'Intel / AMD processor',
  'download.platform.arch.arm64': 'ARM processor',
  'download.platform.currentSystem': 'Current system',
  'download.platform.recommended': 'Recommended download',
  'download.platform.otherPlatforms': 'More downloads',
  'download.platform.chooseApp': 'Choose an app',
  'download.platform.ios.chooseDesc':
    'MostBox is on the App Store outside mainland China; the mainland China edition, 墨盒 (InkBox), is coming soon.',
  'download.platform.android.chooseDesc':
    'MostBox is on Google Play; the mainland China edition, 墨盒 (InkBox), is coming soon to Chinese app stores.',
  'download.platform.inkboxSoon': '墨盒 (coming soon)',
  'download.platform.chooseArch': 'Choose a {platform} version',
  'download.platform.macChipHint':
    'The Apple chip version does not run on Intel Macs. Not sure? Open the Apple menu → About This Mac and check "Chip" or "Processor".',
  'download.platform.windowsArchHint':
    'Most PCs need Intel / AMD. Not sure? Open Settings → System → About and check "System type": choose ARM only if it says "ARM-based processor".',
  'download.platform.linuxArchHint':
    'Most PCs need Intel / AMD; Raspberry Pi and similar devices need ARM. Not sure? Run uname -m in a terminal: aarch64 means ARM, x86_64 means Intel / AMD.',
  'download.platform.storeAction': 'Get it on {store}',
  'download.platform.unavailable': 'Unavailable',
  'download.platform.unmatchedDesc':
    'This device could not be identified reliably. Choose an available client below.',
  'download.platform.unavailableDesc':
    'No installer is available for this device. See the other platforms below.',
  'download.platform.ios.name': 'iOS',
  'download.platform.ios.desc':
    'Available on the App Store; not yet available in mainland China.',
  'download.platform.android.name': 'Android',
  'download.platform.android.desc':
    'Available on Google Play; a mainland China app store version is still in preparation.',
} as const
