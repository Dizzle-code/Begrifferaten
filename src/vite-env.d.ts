/// <reference types="svelte" />
/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Public web address of the hosted game, used for invite links from the native apps. */
  readonly VITE_PUBLIC_URL?: string
}
