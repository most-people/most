export const appMessages = {
  'app.privacy.checking': {
    'zh-CN': '正在检查隐私设置',
    'zh-TW': '正在檢查隱私設定',
    en: 'Checking privacy settings',
  },
  'app.privacy.title': {
    'zh-CN': '隐私保护与使用条款',
    'zh-TW': '隱私保護與使用條款',
    en: 'Privacy and Terms',
  },
  'app.privacy.body': {
    'zh-CN':
      '使用前请阅读并同意隐私政策和使用条款。同意后，{brand} 才会启动 P2P 核心。P2P 连接会让其他节点和网络基础设施处理建立连接所需的 IP 地址、连接时间和网络元数据。',
    'zh-TW':
      '使用前請閱讀並同意隱私政策和使用條款。同意後，{brand} 才會啟動 P2P 核心。P2P 連線會讓其他節點和網路基礎設施處理建立連線所需的 IP 位址、連線時間和網路中繼資料。',
    en: 'Before using {brand}, read and accept the Privacy Policy and Terms of Use. The P2P core starts only after you accept. Other peers and network infrastructure process the IP address, connection time, and network metadata required to establish P2P connections.',
  },
  'app.privacy.bodyWeb': {
    'zh-CN':
      '使用前请阅读并同意隐私政策和使用条款。Web 版只连接你指定的 MostBox 节点，不在浏览器中运行 P2P 核心或做种。远程节点会处理文件操作、账号签名和建立连接所需的网络元数据。',
    'zh-TW':
      '使用前請閱讀並同意隱私政策和使用條款。Web 版只連線你指定的 MostBox 節點，不在瀏覽器中執行 P2P 核心或做種。遠端節點會處理檔案操作、帳號簽章和建立連線所需的網路中繼資料。',
    en: 'Before using {brand}, read and accept the Privacy Policy and Terms of Use. The Web app only connects to the MostBox node you choose; it does not run the P2P core or seed files in your browser. The remote node processes file operations, account signatures, and the network metadata needed to establish connections.',
  },
  'app.privacy.openPrivacy': {
    'zh-CN': '查看隐私政策',
    'zh-TW': '查看隱私政策',
    en: 'View Privacy Policy',
  },
  'app.privacy.openTerms': {
    'zh-CN': '查看使用条款',
    'zh-TW': '查看使用條款',
    en: 'View Terms of Use',
  },
  'app.privacy.accept': {
    'zh-CN': '同意并继续',
    'zh-TW': '同意並繼續',
    en: 'Accept and Continue',
  },
  'app.privacy.decline': {
    'zh-CN': '不同意',
    'zh-TW': '不同意',
    en: 'Decline',
  },
  'app.privacy.declineAndExit': {
    'zh-CN': '不同意并退出',
    'zh-TW': '不同意並退出',
    en: 'Decline and Exit',
  },
  'app.privacy.declineTitle': {
    'zh-CN': '尚未同意隐私政策',
    'zh-TW': '尚未同意隱私政策',
    en: 'Privacy Policy not accepted',
  },
  'app.privacy.declineBody': {
    'zh-CN': '{brand} 不会启动 P2P 核心。你可以关闭应用。',
    'zh-TW': '{brand} 不會啟動 P2P 核心。你可以關閉應用程式。',
    en: '{brand} will not start the P2P core. You can close the app.',
  },
  'app.privacy.saveFailedTitle': {
    'zh-CN': '无法保存隐私设置',
    'zh-TW': '無法儲存隱私設定',
    en: 'Could not save privacy setting',
  },
  'app.privacy.saveFailedBody': {
    'zh-CN': '请检查设备存储后重试。P2P 核心尚未启动。',
    'zh-TW': '請檢查裝置儲存空間後重試。P2P 核心尚未啟動。',
    en: 'Check device storage and try again. The P2P core has not started.',
  },
  'app.link.invalidTitle': {
    'zh-CN': '分享链接无效',
    'zh-TW': '分享連結無效',
    en: 'Invalid share link',
  },
  'app.link.invalid': {
    'zh-CN': '请输入有效的 most:// 链接、网页链接或 CID',
    'zh-TW': '請輸入有效的 most:// 連結、網頁連結或 CID',
    en: 'Enter a valid most:// link, web link, or CID',
  },
  'app.link.empty': {
    'zh-CN': '请输入 most:// 链接、网页链接或 CID',
    'zh-TW': '請輸入 most:// 連結、網頁連結或 CID',
    en: 'Enter a most:// link, web link, or CID',
  },
  'app.link.unsupportedPath': {
    'zh-CN': 'most:// 链接不能包含额外路径',
    'zh-TW': 'most:// 分享連結不能包含額外路徑',
    en: 'A most:// link cannot contain an extra path',
  },
  'app.link.unsupportedQuery': {
    'zh-CN': '分享链接只支持 filename 参数',
    'zh-TW': '分享連結僅支援 filename 參數',
    en: 'A share link only supports the filename parameter',
  },
  'app.core.notReadyTitle': {
    'zh-CN': 'P2P 核心未就绪',
    'zh-TW': 'P2P 核心尚未就緒',
    en: 'P2P core not ready',
  },
  'app.core.notReadyBody': {
    'zh-CN': '请等待状态变为“在线”后再继续。',
    'zh-TW': '請等待狀態變為「在線」後再繼續。',
    en: 'Wait until the status changes to Online before continuing.',
  },
  'app.file.unsupported': {
    'zh-CN': '不支持此文件',
    'zh-TW': '不支援此檔案',
    en: 'Unsupported file',
  },
  'app.file.previewLoading': {
    'zh-CN': '正在加载预览',
    'zh-TW': '正在載入預覽',
    en: 'Loading preview',
  },
  'app.file.previewFailed': {
    'zh-CN': '无法显示文件预览',
    'zh-TW': '無法顯示檔案預覽',
    en: 'Could not display the file preview',
  },
  'app.file.linkMissing': {
    'zh-CN': '未生成分享链接',
    'zh-TW': '未產生分享連結',
    en: 'No share link was generated',
  },
  'app.publish.completeBody': {
    'zh-CN': '分享链接已复制，文件正在前台做种。',
    'zh-TW': '分享連結已複製，檔案正在前景做種。',
    en: 'The share link was copied and the file is seeding in the foreground.',
  },
  'app.publish.view': {
    'zh-CN': '查看',
    'zh-TW': '查看',
    en: 'View',
  },
  'app.publish.remoteCompleteBody': {
    'zh-CN': '分享链接已复制，文件正在远程节点做种。',
    'zh-TW': '分享連結已複製，檔案正在遠端節點做種。',
    en: 'The share link was copied and the file is seeding on the remote node.',
  },
  'app.publish.failedTitle': {
    'zh-CN': '发布失败',
    'zh-TW': '發佈失敗',
    en: 'Publish failed',
  },
  'app.publish.failedBody': {
    'zh-CN': '请选择可读取的文件',
    'zh-TW': '請選擇可讀取的檔案',
    en: 'Select a readable file',
  },
  'app.clipboard.failed': {
    'zh-CN': '无法读取剪贴板，请手动输入分享链接。',
    'zh-TW': '無法讀取剪貼簿，請手動輸入分享連結。',
    en: 'Could not read the clipboard. Enter the share link manually.',
  },
  'app.download.completeTitle': {
    'zh-CN': '下载完成',
    'zh-TW': '下載完成',
    en: 'Download complete',
  },
  'app.download.completeBody': {
    'zh-CN': '文件已通过 CID 校验并开始前台做种。',
    'zh-TW': '檔案已通過 CID 驗證並開始在前景做種。',
    en: 'The file passed CID verification and is now seeding in the foreground.',
  },
  'app.download.remoteCompleteBody': {
    'zh-CN': '文件已通过 CID 校验并由远程节点持续做种。',
    'zh-TW': '檔案已通過 CID 驗證並由遠端節點持續做種。',
    en: 'The file passed CID verification and is now seeding on the remote node.',
  },
  'app.download.later': {
    'zh-CN': '稍后',
    'zh-TW': '稍後',
    en: 'Later',
  },
  'app.download.openOther': {
    'zh-CN': '用其他应用打开',
    'zh-TW': '使用其他應用程式開啟',
    en: 'Open in another app',
  },
  'app.download.retryUnavailableTitle': {
    'zh-CN': '无法重试',
    'zh-TW': '無法重試',
    en: 'Cannot retry',
  },
  'app.download.retryUnavailableBody': {
    'zh-CN': '这条下载记录缺少分享链接。',
    'zh-TW': '這筆下載記錄缺少分享連結。',
    en: 'This download record does not contain a share link.',
  },
  'app.download.failedTitle': {
    'zh-CN': '下载失败',
    'zh-TW': '下載失敗',
    en: 'Download failed',
  },
  'app.download.retryFailed': {
    'zh-CN': '重试失败',
    'zh-TW': '重試失敗',
    en: 'Retry failed',
  },
  'app.transfer.errorTitle': {
    'zh-CN': '传输错误详情',
    'zh-TW': '傳輸錯誤詳情',
    en: 'Transfer error details',
  },
  'app.transfer.noDetails': {
    'zh-CN': '没有更多错误信息',
    'zh-TW': '沒有更多錯誤資訊',
    en: 'No additional error details',
  },
  'app.holding.deleteTitle': {
    'zh-CN': '删除本机文件',
    'zh-TW': '刪除本機檔案',
    en: 'Delete local file',
  },
  'app.holding.deleteBody': {
    'zh-CN':
      '将移除 {fileName} 并停止为这个 CID 做种。已另存的副本不会被删除。',
    'zh-TW': '將移除 {fileName} 並停止為此 CID 做種。已另存的副本不會被刪除。',
    en: 'This removes {fileName} and stops seeding this CID. Copies saved elsewhere will not be deleted.',
  },
  'app.holding.deleted': {
    'zh-CN': '已删除本机文件并停止做种',
    'zh-TW': '已刪除本機檔案並停止做種',
    en: 'Local file deleted and seeding stopped',
  },
  'app.holding.deleteRecordTitle': {
    'zh-CN': '删除文件记录',
    'zh-TW': '刪除檔案記錄',
    en: 'Delete file record',
  },
  'app.holding.deleteRecordBody': {
    'zh-CN':
      '这台设备上没有 {fileName}。将从你所有设备的文件列表中删除这条记录，已保存在其他设备上的文件不会被删除。',
    'zh-TW':
      '這台裝置上沒有 {fileName}。將從你所有裝置的檔案列表中刪除這條記錄，已儲存在其他裝置上的檔案不會被刪除。',
    en: '{fileName} is not on this device. This removes its record from the file list on all your devices; copies other devices hold are not deleted.',
  },
  'app.holding.recordDeleted': {
    'zh-CN': '已从文件列表删除',
    'zh-TW': '已從檔案列表刪除',
    en: 'Removed from the file list',
  },
  'app.holding.deleteFailedTitle': {
    'zh-CN': '删除失败',
    'zh-TW': '刪除失敗',
    en: 'Delete failed',
  },
  'app.file.exportMissing': {
    'zh-CN': '导出的文件不存在，请重新下载后再试',
    'zh-TW': '匯出的檔案不存在，請重新下載後再試',
    en: 'The exported file does not exist. Download it again and retry.',
  },
  'app.device.shareUnavailable': {
    'zh-CN': '当前设备不支持系统分享',
    'zh-TW': '目前裝置不支援系統分享',
    en: 'System sharing is not available on this device',
  },
  'app.file.shareDialog': {
    'zh-CN': '分享 {fileName}',
    'zh-TW': '分享 {fileName}',
    en: 'Share {fileName}',
  },
  'app.file.shareFailedTitle': {
    'zh-CN': '分享失败',
    'zh-TW': '分享失敗',
    en: 'Share failed',
  },
  'app.file.shareFailedBody': {
    'zh-CN': '无法分享文件',
    'zh-TW': '無法分享檔案',
    en: 'Could not share the file',
  },
  'app.device.openUnavailable': {
    'zh-CN': '当前设备不支持打开文件',
    'zh-TW': '目前裝置不支援開啟檔案',
    en: 'Opening files is not available on this device',
  },
  'app.file.openDialog': {
    'zh-CN': '打开 {fileName}',
    'zh-TW': '開啟 {fileName}',
    en: 'Open {fileName}',
  },
  'app.file.openFailedTitle': {
    'zh-CN': '打开失败',
    'zh-TW': '開啟失敗',
    en: 'Open failed',
  },
  'app.file.openFailedBody': {
    'zh-CN': '无法打开文件',
    'zh-TW': '無法開啟檔案',
    en: 'Could not open the file',
  },
  'app.device.exportUnavailable': {
    'zh-CN': '当前设备不支持导出文件',
    'zh-TW': '目前裝置不支援匯出檔案',
    en: 'Exporting files is not available on this device',
  },
  'app.file.saveDialog': {
    'zh-CN': '存储 {fileName}',
    'zh-TW': '儲存 {fileName}',
    en: 'Save {fileName}',
  },
  'app.file.saveSuccessTitle': {
    'zh-CN': '保存成功',
    'zh-TW': '儲存成功',
    en: 'Saved',
  },
  'app.file.saveSuccessBody': {
    'zh-CN': '已保存 {fileName}',
    'zh-TW': '已儲存 {fileName}',
    en: 'Saved {fileName}',
  },
  'app.file.saveFailedTitle': {
    'zh-CN': '保存失败',
    'zh-TW': '儲存失敗',
    en: 'Save failed',
  },
  'app.file.saveFailedBody': {
    'zh-CN': '无法保存文件',
    'zh-TW': '無法儲存檔案',
    en: 'Could not save the file',
  },
  'app.file.saveIncompleteBody': {
    'zh-CN': '保存失败，所选目录中可能残留不完整文件。请检查并删除后重试。',
    'zh-TW': '儲存失敗，所選目錄中可能殘留不完整檔案。請檢查並刪除後重試。',
    en: 'Saving failed and an incomplete file may remain in the selected folder. Check and remove it before retrying.',
  },
  'app.link.openFailed': {
    'zh-CN': '无法打开链接',
    'zh-TW': '無法開啟連結',
    en: 'Could not open link',
  },
  'app.node.starting': {
    'zh-CN': '节点启动中',
    'zh-TW': '節點啟動中',
    en: 'Node starting',
  },
  'app.share.message': {
    'zh-CN': '发给你一个文件：{fileName}\n打开链接接收：\n{link}',
    'zh-TW': '傳給你一個檔案：{fileName}\n開啟連結接收：\n{link}',
    en: 'A file for you: {fileName}\nOpen the link to receive it:\n{link}',
  },
  'app.receive.confirmTitle': {
    'zh-CN': '确认接收',
    'zh-TW': '確認接收',
    en: 'Confirm receipt',
  },
  'app.receive.title': {
    'zh-CN': '接收文件',
    'zh-TW': '接收檔案',
    en: 'Receive file',
  },
  'app.receive.changeLink': {
    'zh-CN': '修改链接',
    'zh-TW': '修改連結',
    en: 'Change link',
  },
  'app.receive.shareLink': {
    'zh-CN': '分享链接',
    'zh-TW': '分享連結',
    en: 'Share link',
  },
  'app.receive.linkPlaceholder': {
    'zh-CN': '粘贴 most://、网页链接或 CID',
    'zh-TW': '貼上 most://、網頁連結或 CID',
    en: 'Paste most://, a web link, or a CID',
  },
  'app.receive.paste': {
    'zh-CN': '粘贴',
    'zh-TW': '貼上',
    en: 'Paste',
  },
  'app.receive.trustHint': {
    'zh-CN':
      '仅接收你信任且有权下载的文件。下载完成后将校验 CID，并在应用前台继续做种。',
    'zh-TW':
      '僅接收你信任且有權下載的檔案。下載完成後將驗證 CID，並在應用程式前景繼續做種。',
    en: 'Only receive files you trust and are authorized to download. The app verifies the CID and continues seeding in the foreground.',
  },
  'app.receive.downloading': {
    'zh-CN': '下载并校验中',
    'zh-TW': '正在下載並驗證',
    en: 'Downloading and verifying',
  },
  'app.receive.confirmDownload': {
    'zh-CN': '确认下载',
    'zh-TW': '確認下載',
    en: 'Confirm download',
  },
  'app.receive.checkLink': {
    'zh-CN': '检查链接',
    'zh-TW': '檢查連結',
    en: 'Check link',
  },
  'app.receive.checking': {
    'zh-CN': '正在查看链接内容…',
    'zh-TW': '正在查看連結內容…',
    en: 'Checking what the link contains…',
  },
  'app.receive.checkRetry': {
    'zh-CN': '重试',
    'zh-TW': '重試',
    en: 'Try again',
  },
  'app.folder.selectAll': {
    'zh-CN': '全选',
    'zh-TW': '全選',
    en: 'Select all',
  },
  'app.folder.selectNone': {
    'zh-CN': '全不选',
    'zh-TW': '全不選',
    en: 'Select none',
  },
  'app.folder.selected': {
    'zh-CN': '已选 {count}/{total} 个文件，共 {size}',
    'zh-TW': '已選 {count}/{total} 個檔案，共 {size}',
    en: '{count} of {total} files selected, {size}',
  },
  'app.folder.local': {
    'zh-CN': '已有',
    'zh-TW': '已有',
    en: 'Already saved',
  },
  'app.folder.empty': {
    'zh-CN': '文件夹里没有文件。',
    'zh-TW': '資料夾裡沒有檔案。',
    en: 'This folder has no files.',
  },
  'app.download.partialTitle': {
    'zh-CN': '有 {count} 个文件未下载',
    'zh-TW': '有 {count} 個檔案未下載',
    en: 'Files not downloaded: {count}',
  },
  'app.download.partialBody': {
    'zh-CN':
      '其余文件已下载。以下文件暂无在线种子，稍后可再次打开链接补下：\n{files}',
    'zh-TW':
      '其餘檔案已下載。以下檔案暫無線上種子，稍後可再次開啟連結補下：\n{files}',
    en: 'The other files were downloaded. These have no online seed; open the link again later to get them:\n{files}',
  },
} as const
