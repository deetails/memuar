export const settingsSections = ['general', 'notifications', 'recording', 'summaries', 'connections', 'storage', 'mask', 'beta'] as const
export type SettingsSection = typeof settingsSections[number]
export const settingsRoute = (section: SettingsSection) => section === 'general' ? '/settings' : '/settings/' + section
export const isSettingsRoute = (route: string) => route === '/settings' || route.startsWith('/settings/')

/** The renderer can navigate only within this workspace. */
export const isAppRoute = (route: unknown): route is string => typeof route === 'string' &&
  (['', '/meetings', '/search', '/chat', '/trash', '/settings', '/settings/import', '/settings/calendar', '/settings/recordings', '/settings/notes-model', '/settings/summary'].includes(route) || settingsSections.some(section => settingsRoute(section) === route) ||
    /^\/(?:note|chat|folder)\/[\w-]+$/.test(route))
