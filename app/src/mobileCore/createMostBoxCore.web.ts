import { MobileNodeClient } from './mobileClient'
import { PRODUCT_PROFILE } from '../product/productProfile'
import type { MostBoxMobileClient } from './types'

type CreateMostBoxCoreOptions = {
  storagePath: string
}

export function createMostBoxCore({
  storagePath,
}: CreateMostBoxCoreOptions): MostBoxMobileClient {
  return new MobileNodeClient({
    bundle: '',
    storagePath,
    remoteOnly: true,
    // Where people can sign in; phones without remote nodes have no accounts.
    guests: PRODUCT_PROFILE.features.remoteNode,
  })
}
