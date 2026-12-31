import { testPendingDial } from '../../server/tests/helpers/pendingDial.js'

testPendingDial(new URL('../package.json', import.meta.url))
