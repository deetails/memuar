import { ipcMain, Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { onLanguage, t } from '../shared/i18n'
import { productName } from '../shared/project'
import { quitByUser } from './quitByUser'

/**
 * The Mac's menu bar for Molva: Electron's own menu, with every label in the interface language
 * (Electron's are English only). The roles keep what each item does and its shortcut. Quit is the person's own,
 * so an AI app won't start Molva again until they open it (#147).
 */
export function appMenuTemplate(name: string = productName, sidebar?: { open: boolean | null; toggle(): void }, reopen?: () => void, os = 'darwin', tour?: { available(): boolean; show(): void }): MenuItemConstructorOptions[] {
  if (os !== 'darwin') return pcMenuTemplate(sidebar)
  // The tour, from the app menu and from Help: the same action, and it does nothing during the first run.
  const tourItem = (id: string): MenuItemConstructorOptions => ({
    id, label: t('Show the tour again'), enabled: tour?.available() ?? false, click: () => tour?.show(),
  })
  return [
    { label: name, submenu: [
      { role: 'about', label: t('About {app}', { app: name }) },
      tourItem('show-tour'),
      { type: 'separator' },
      { role: 'services', label: t('Services') },
      { type: 'separator' },
      { role: 'hide', label: t('Hide {app}', { app: name }) },
      { role: 'hideOthers', label: t('Hide Others') },
      { role: 'unhide', label: t('Show All') },
      { type: 'separator' },
      { id: 'quit', label: t('Quit {app}', { app: name }), accelerator: 'Command+Q', click: () => quitByUser() },
    ] },
    { label: t('File'), submenu: [
      // With no visible renderer, these app-local shortcuts only bring the retained window back.
      ...(reopen ? ['N', 'J'].map(key => ({ id: `reopen-${key}`, label: t('Open Memuar'), accelerator: `Command+${key}`, visible: false, acceleratorWorksWhenHidden: true, click: reopen })) : []),
      { role: 'close', label: t('Close Window') },
    ] },
    { label: t('Edit'), submenu: [
      { role: 'undo', label: t('Undo') },
      { role: 'redo', label: t('Redo') },
      { type: 'separator' },
      { role: 'cut', label: t('Cut') },
      { role: 'copy', label: t('Copy') },
      { role: 'paste', label: t('Paste') },
      { role: 'pasteAndMatchStyle', label: t('Paste and Match Style') },
      { role: 'delete', label: t('Delete') },
      { role: 'selectAll', label: t('Select All') },
    ] },
    { label: t('View'), submenu: [
      { id: 'toggle-sidebar', label: sidebar?.open ? t('Hide Sidebar') : t('Show Sidebar'), accelerator: 'Control+Command+S', enabled: sidebar?.open != null, click: () => sidebar?.toggle() },
      { type: 'separator' },
      { role: 'reload', label: t('Reload') },
      { role: 'forceReload', label: t('Force Reload') },
      { role: 'toggleDevTools', label: t('Toggle Developer Tools') },
      { type: 'separator' },
      { role: 'resetZoom', label: t('Actual Size') },
      { role: 'zoomIn', label: t('Zoom In') },
      { role: 'zoomOut', label: t('Zoom Out') },
      { type: 'separator' },
      { role: 'togglefullscreen', label: t('Toggle Full Screen') },
    ] },
    { role: 'windowMenu', label: t('Window'), submenu: [
      { role: 'minimize', label: t('Minimize') },
      { role: 'zoom', label: t('Zoom') },
      { type: 'separator' },
      { role: 'front', label: t('Bring All to Front') },
    ] },
    // Help: the tour again, next to the app menu's own item
    { label: t('Help'), submenu: [
      tourItem('help-show-tour'),
    ] },
  ]
}

/**
 * Windows and Linux: no app menu and no Mac-only items. The windows hide the menu bar; the menu stays
 * for its shortcuts (zoom, reload, the sidebar), with Ctrl.
 */
function pcMenuTemplate(sidebar?: { open: boolean | null; toggle(): void }): MenuItemConstructorOptions[] {
  return [
    { label: t('File'), submenu: [
      { role: 'close', label: t('Close Window'), accelerator: 'Ctrl+W' },
      { id: 'quit', label: t('Quit {app}', { app: productName }), accelerator: 'Ctrl+Q', click: () => quitByUser() },
    ] },
    { label: t('Edit'), submenu: [
      { role: 'undo', label: t('Undo') },
      { role: 'redo', label: t('Redo') },
      { type: 'separator' },
      { role: 'cut', label: t('Cut') },
      { role: 'copy', label: t('Copy') },
      { role: 'paste', label: t('Paste') },
      { role: 'pasteAndMatchStyle', label: t('Paste and Match Style'), accelerator: 'Ctrl+Shift+V' },
      { role: 'delete', label: t('Delete') },
      { role: 'selectAll', label: t('Select All') },
    ] },
    { label: t('View'), submenu: [
      { id: 'toggle-sidebar', label: sidebar?.open ? t('Hide Sidebar') : t('Show Sidebar'), accelerator: 'Ctrl+Shift+S', enabled: sidebar?.open != null, click: () => sidebar?.toggle() },
      { type: 'separator' },
      { role: 'reload', label: t('Reload') },
      { role: 'forceReload', label: t('Force Reload') },
      { role: 'toggleDevTools', label: t('Toggle Developer Tools') },
      { type: 'separator' },
      { role: 'resetZoom', label: t('Actual Size') },
      { role: 'zoomIn', label: t('Zoom In') },
      { role: 'zoomOut', label: t('Zoom Out') },
      { type: 'separator' },
      { role: 'togglefullscreen', label: t('Toggle Full Screen') },
    ] },
    { label: t('Window'), submenu: [
      { role: 'minimize', label: t('Minimize'), accelerator: 'Ctrl+M' },
    ] },
  ]
}

/** Sets the menu, and sets it again when the interface language changes */
export function installAppMenu(mainWindow: () => BrowserWindow | undefined, reopen?: () => void, os = 'darwin', tour?: { available(): boolean; show(): void }) {
  let open: boolean | null = null
  const toggle = () => {
    const window = mainWindow()
    if (open !== null && window && !window.isDestroyed()) window.webContents.send('sidebar:toggle')
  }
  const set = () => Menu.setApplicationMenu(Menu.buildFromTemplate(appMenuTemplate(productName, { open, toggle }, reopen && !mainWindow()?.isVisible() ? reopen : undefined, os, tour)))
  ipcMain.on('sidebar:state', (event, value: unknown) => {
    if (event.sender !== mainWindow()?.webContents || (value !== null && typeof value !== 'boolean') || value === open) return
    open = value
    set()
  })
  set()
  onLanguage(set)
  return set
}
