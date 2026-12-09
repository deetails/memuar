export type ModelBlock = 'in-use' | 'downloading' | 'busy'
export type LocalModel = {
  id: string
  name: string
  purpose: string
  bytes: number
  inUse: boolean
  fraction?: number
  blocked?: ModelBlock
  /** how fast the download goes now, in bytes per second */
  speed?: number
  /** how long the download still takes, in seconds */
  etaSec?: number
  /** the download can be stopped: it is running and the person may end it */
  cancellable?: boolean
}
export type ModelInventory = { models: LocalModel[]; bytes: number }
export type RemoveModelResult = 'removed' | 'missing' | 'failed' | ModelBlock

/** A model found on this computer: its name, where it was found and how big it is */
export type FoundOnDisk = {
  id: string
  name: string
  /** where the files came from: another app's models folder, the Hugging Face cache, or the folder the person chose */
  source: string
  bytes: number
}
/** The models Molva found on this computer, waiting for the person to say what to do with them */
export type FoundModels = { models: FoundOnDisk[]; /** the folder the person pointed at, when it was set */ folder?: string }
export type ReuseChoice = 'use' | 'download'
/** Where the answer came from: a button in the dialog, the time running out, or the app's window closing */
export type ReuseSource = 'button' | 'timeout'
