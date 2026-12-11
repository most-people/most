export const zhCNProfileMessages = {
  'profile.meta.title': '个人资料 | MostBox',
  'profile.meta.desc': '管理 MostBox 账号头像、显示名称和本地身份信息。',
  'profile.signedOut.title': '请先登录',
  'profile.signedOut.desc': '登录后管理头像、名称和身份信息。',
  'profile.section.theme': '主题',
  'profile.section.advanced': '高级',
  'profile.section.profile': '个人资料',
  'profile.section.accountGroup': '账号',
  'profile.section.avatar': '头像',
  'profile.section.backup': '账号备份',
  'profile.section.backup.desc':
    '手动备份或恢复加密账号数据，包括显示名称、头像、标签、偏好设置、文件目录、频道和本节点可读的聊天记录。“备份到本地”只保留文件链接、不含文件内容；需要文件内容时用“备份到文件夹”。恢复需要同一用户名和密码。',
  'profile.section.sync': '账号同步',
  'profile.section.sync.desc':
    '在不同设备上登录同一账号，名称、频道和文件列表会自动保持一致。文件本身不会同步，要用时再下载。',
  'profile.sync.local': '本机节点已自动开启同步。',
  'profile.sync.remoteOn':
    '已开启。这个节点能看到你的频道、资料和文件列表，不信任它可以关闭。',
  'profile.sync.remoteWarning':
    '开启后，这个节点能看到你的频道、资料和文件列表。只在你信任它时开启。',
  'profile.sync.devices': '已同步 {count} 台设备',
  'profile.sync.enable': '开启同步',
  'profile.sync.disable': '关闭同步',
  'profile.sync.error': '同步设置失败，请稍后重试',
  'profile.sync.needsNode': '连接节点后才能开启同步。',
  'profile.backup.needsNode': '连接节点后才能备份或恢复。',
  'profile.logout.backupReminder':
    '退出登录前，建议先备份到本地，避免显示名称、头像、偏好设置和本机资料丢失。',
  'profile.label.displayName': '显示名称',
  'profile.label.username': '用户名',
  'profile.label.tag': '标签（{locale}）',
  'profile.label.customAvatar': '自定义头像 URL',
  'profile.action.save': '保存',
  'profile.action.clearTagInput': '清空标签输入',
  'profile.action.openWallet': '打开 Web3 钱包',
  'profile.backup.action.exportLocal': '备份到本地',
  'profile.backup.action.importLocal': '从本地恢复',
  'profile.backup.action.exportDirectory': '备份到文件夹（含文件内容）',
  'profile.backup.action.importDirectory': '从文件夹恢复',
  'profile.backup.directoryNote':
    '文件夹备份中的聊天记录已加密，文件内容是原样保存、不加密的，请妥善保管。',
  'profile.backup.directoryUnsupported':
    '当前浏览器不支持文件夹备份；需要连同文件内容备份时，请使用桌面版或 Chrome、Edge。',
  'profile.backup.toast.exportedDirectory':
    '已备份到文件夹：{channels} 个频道、{entries} 条聊天记录、{included} 个文件内容（{size}）；{skipped} 个文件本机没有内容，未包含',
  'profile.backup.toast.restoredFiles':
    '文件内容：{restored} 个已恢复并开始做种，{present} 个本机已有，{rejected} 个校验失败或上传出错未保存，{missing} 个备份中没有',
  'profile.backup.status.exporting': '正在导出',
  'profile.backup.status.importing': '正在导入',
  'profile.backup.confirm.importTitle': '确认导入备份',
  'profile.backup.confirm.restore':
    '导入备份会合并账号元数据、文件目录和频道偏好，继续吗？',
  'profile.backup.toast.exportedLocal':
    '账号备份已导出：{channels} 个频道、{entries} 条聊天记录、{files} 个文件链接（不含文件内容）',
  'profile.backup.toast.restoredLocal':
    '已导入账号备份：{restored} 条聊天记录校验通过，{rejected} 条校验失败未导入',
  'profile.backup.toast.cancelRestore': '已取消恢复',
  'profile.backup.error.backendRequired': '请先连接 MostBox 后端',
  'profile.backup.error.loginRequired': '请先登录',
  'profile.backup.error.ownerMismatch': '备份不属于当前账号',
  'profile.backup.error.exportFailed': '导出备份失败',
  'profile.backup.error.importFailed': '导入备份失败',
  'profile.backup.error.profileSaveFailed':
    '资料已保存到本机，但写入后端 profile 失败',
  'profile.toast.saved': '资料已保存',
  'profile.tag.placeholder': '输入当前语言的标签',
  'profile.tag.invalid': '标签无效或超过 50 个字符',
  'profile.toast.avatarUpdated': '头像已更新',
  'profile.avatar.address': '地址头像',
  'profile.avatar.custom': '自定义头像',
  'profile.avatar.sweater-cat': '毛衣黑猫',
  'profile.avatar.meadow': '草地奔跑',
  'profile.avatar.underwater': '水下人像',
  'profile.avatar.starlight': '星河漫游',
  'profile.avatar.flower-cat': '花丛黑猫',
  'profile.avatar.cat-and-bird': '猫与鸟',
} as const

export const zhTWProfileMessages = {
  'profile.meta.title': '個人資料 | MostBox',
  'profile.meta.desc': '管理 MostBox 帳號頭像、顯示名稱和本機身份資訊。',
  'profile.signedOut.title': '請先登入',
  'profile.signedOut.desc': '登入後管理頭像、名稱和身份資訊。',
  'profile.section.theme': '主題',
  'profile.section.advanced': '進階',
  'profile.section.profile': '個人資料',
  'profile.section.accountGroup': '帳號',
  'profile.section.avatar': '頭像',
  'profile.section.backup': '帳號備份',
  'profile.section.backup.desc':
    '手動備份或恢復加密帳號資料，包括顯示名稱、頭像、標籤、偏好設定、檔案目錄、頻道和本節點可讀的聊天記錄。「備份到本機」只保留檔案連結、不含檔案內容；需要檔案內容時用「備份到資料夾」。恢復需要同一使用者名稱和密碼。',
  'profile.section.sync': '帳號同步',
  'profile.section.sync.desc':
    '在不同裝置上登入同一帳號，名稱、頻道和檔案列表會自動保持一致。檔案本身不會同步，要用時再下載。',
  'profile.sync.local': '本機節點已自動開啟同步。',
  'profile.sync.remoteOn':
    '已開啟。這個節點能看到你的頻道、資料和檔案列表，不信任它可以關閉。',
  'profile.sync.remoteWarning':
    '開啟後，這個節點能看到你的頻道、資料和檔案列表。只在你信任它時開啟。',
  'profile.sync.devices': '已同步 {count} 台裝置',
  'profile.sync.enable': '開啟同步',
  'profile.sync.disable': '關閉同步',
  'profile.sync.error': '同步設定失敗，請稍後重試',
  'profile.sync.needsNode': '連接節點後才能開啟同步。',
  'profile.backup.needsNode': '連接節點後才能備份或恢復。',
  'profile.logout.backupReminder':
    '登出前，建議先備份到本機，避免顯示名稱、頭像、偏好設定和本機資料遺失。',
  'profile.label.displayName': '顯示名稱',
  'profile.label.username': '使用者名稱',
  'profile.label.tag': '標籤（{locale}）',
  'profile.label.customAvatar': '自訂頭像 URL',
  'profile.action.save': '儲存',
  'profile.action.clearTagInput': '清空標籤輸入',
  'profile.action.openWallet': '開啟 Web3 錢包',
  'profile.backup.action.exportLocal': '備份到本機',
  'profile.backup.action.importLocal': '從本機恢復',
  'profile.backup.action.exportDirectory': '備份到資料夾（含檔案內容）',
  'profile.backup.action.importDirectory': '從資料夾恢復',
  'profile.backup.directoryNote':
    '資料夾備份中的聊天記錄已加密，檔案內容是原樣儲存、不加密的，請妥善保管。',
  'profile.backup.directoryUnsupported':
    '目前瀏覽器不支援資料夾備份；需要連同檔案內容備份時，請使用桌面版或 Chrome、Edge。',
  'profile.backup.toast.exportedDirectory':
    '已備份到資料夾：{channels} 個頻道、{entries} 則聊天記錄、{included} 個檔案內容（{size}）；{skipped} 個檔案本機沒有內容，未包含',
  'profile.backup.toast.restoredFiles':
    '檔案內容：{restored} 個已恢復並開始做種，{present} 個本機已有，{rejected} 個校驗失敗或上傳出錯未儲存，{missing} 個備份中沒有',
  'profile.backup.status.exporting': '正在匯出',
  'profile.backup.status.importing': '正在匯入',
  'profile.backup.confirm.importTitle': '確認匯入備份',
  'profile.backup.confirm.restore':
    '匯入備份會合併帳號元資料與頻道偏好，繼續嗎？',
  'profile.backup.toast.exportedLocal':
    '帳號備份已匯出：{channels} 個頻道、{entries} 條聊天記錄、{files} 個檔案連結（不含檔案內容）',
  'profile.backup.toast.restoredLocal':
    '已匯入帳號備份：{restored} 條聊天記錄校驗通過，{rejected} 條校驗失敗未匯入',
  'profile.backup.toast.cancelRestore': '已取消恢復',
  'profile.backup.error.backendRequired': '請先連接 MostBox 後端',
  'profile.backup.error.loginRequired': '請先登入',
  'profile.backup.error.ownerMismatch': '備份不屬於目前帳號',
  'profile.backup.error.exportFailed': '匯出備份失敗',
  'profile.backup.error.importFailed': '匯入備份失敗',
  'profile.backup.error.profileSaveFailed':
    '資料已儲存到本機，但寫入後端 profile 失敗',
  'profile.toast.saved': '資料已儲存',
  'profile.tag.placeholder': '輸入目前語言的標籤',
  'profile.tag.invalid': '標籤無效或超過 50 個字元',
  'profile.toast.avatarUpdated': '頭像已更新',
  'profile.avatar.address': '地址頭像',
  'profile.avatar.custom': '自訂頭像',
  'profile.avatar.sweater-cat': '毛衣黑貓',
  'profile.avatar.meadow': '草地奔跑',
  'profile.avatar.underwater': '水下人像',
  'profile.avatar.starlight': '星河漫遊',
  'profile.avatar.flower-cat': '花叢黑貓',
  'profile.avatar.cat-and-bird': '貓與鳥',
} as const

export const enProfileMessages = {
  'profile.meta.title': 'Profile | MostBox',
  'profile.meta.desc':
    'Manage the MostBox account avatar, display name, and local identity.',
  'profile.signedOut.title': 'Sign in first',
  'profile.signedOut.desc': 'Sign in to manage your profile.',
  'profile.section.theme': 'Theme',
  'profile.section.advanced': 'Advanced',
  'profile.section.profile': 'Profile',
  'profile.section.accountGroup': 'Account',
  'profile.section.avatar': 'Avatar',
  'profile.section.backup': 'Account backup',
  'profile.section.backup.desc':
    'Manually back up or restore encrypted account data, including display name, avatar, tags, preferences, file directories, channels, and the chat history this node can read. "Back up locally" keeps only file links, not file contents; use "Back up to folder" to include contents. Restoring requires the same username and password.',
  'profile.section.sync': 'Account sync',
  'profile.section.sync.desc':
    'Sign in with the same account on any device and your name, channels and file list stay the same. Files themselves are not synced; download them when you need them.',
  'profile.sync.local': 'Sync is on automatically for this local node.',
  'profile.sync.remoteOn':
    "On. This node can see your channels, profile and file list. Turn it off if you don't trust it.",
  'profile.sync.remoteWarning':
    'When on, this node can see your channels, profile and file list. Only turn it on if you trust it.',
  'profile.sync.devices': 'Devices synced: {count}',
  'profile.sync.enable': 'Turn on sync',
  'profile.sync.disable': 'Turn off sync',
  'profile.sync.error': 'Could not change sync settings. Try again.',
  'profile.sync.needsNode': 'Connect to a node to turn on sync.',
  'profile.backup.needsNode': 'Connect to a node to back up or restore.',
  'profile.logout.backupReminder':
    'Before signing out, back up locally to avoid losing display name, avatar, preferences, and local data.',
  'profile.label.displayName': 'Display name',
  'profile.label.username': 'Username',
  'profile.label.tag': 'Tag ({locale})',
  'profile.label.customAvatar': 'Custom avatar URL',
  'profile.action.save': 'Save',
  'profile.action.clearTagInput': 'Clear tag input',
  'profile.action.openWallet': 'Open Web3 wallet',
  'profile.backup.action.exportLocal': 'Back up locally',
  'profile.backup.action.importLocal': 'Restore from local',
  'profile.backup.action.exportDirectory':
    'Back up to folder (with file content)',
  'profile.backup.action.importDirectory': 'Restore from folder',
  'profile.backup.directoryNote':
    'In a folder backup the chat records are encrypted; file content is stored as is, without encryption. Keep the folder safe.',
  'profile.backup.directoryUnsupported':
    'This browser cannot back up to a folder. To include file content, use the desktop app, Chrome or Edge.',
  'profile.backup.toast.exportedDirectory':
    'Backed up to folder: {channels} channels, {entries} chat records, {included} files with content ({size}); {skipped} files have no content on this node and were left out',
  'profile.backup.toast.restoredFiles':
    'File content: {restored} restored and seeding, {present} already here, {rejected} failed verification or upload and were not saved, {missing} not in the backup',
  'profile.backup.status.exporting': 'Exporting',
  'profile.backup.status.importing': 'Importing',
  'profile.backup.confirm.importTitle': 'Confirm backup import',
  'profile.backup.confirm.restore':
    'Importing a backup will merge account metadata, file directories, and channel preferences. Continue?',
  'profile.backup.toast.exportedLocal':
    'Account backup exported: {channels} channels, {entries} chat records, {files} file links (file contents not included)',
  'profile.backup.toast.restoredLocal':
    'Account backup imported: {restored} chat records verified, {rejected} failed verification and were skipped',
  'profile.backup.toast.cancelRestore': 'Restore cancelled',
  'profile.backup.error.backendRequired':
    'Connect to the MostBox backend first',
  'profile.backup.error.loginRequired': 'Sign in first',
  'profile.backup.error.ownerMismatch':
    'This backup belongs to another account',
  'profile.backup.error.exportFailed': 'Backup export failed',
  'profile.backup.error.importFailed': 'Backup import failed',
  'profile.backup.error.profileSaveFailed':
    'Profile was saved locally, but backend profile save failed',
  'profile.toast.saved': 'Profile saved',
  'profile.tag.placeholder': 'Enter the tag for this language',
  'profile.tag.invalid': 'Tag is invalid or exceeds 50 characters',
  'profile.toast.avatarUpdated': 'Avatar updated',
  'profile.avatar.address': 'Address avatar',
  'profile.avatar.custom': 'Custom avatar',
  'profile.avatar.sweater-cat': 'Cat in a sweater',
  'profile.avatar.meadow': 'Meadow run',
  'profile.avatar.underwater': 'Underwater portrait',
  'profile.avatar.starlight': 'Starlight journey',
  'profile.avatar.flower-cat': 'Cat in flowers',
  'profile.avatar.cat-and-bird': 'Cat and bird',
} as const
