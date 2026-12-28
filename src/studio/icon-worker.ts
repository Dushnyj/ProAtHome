import { bindCatalogue } from './catalogue-worker.ts'
import { bindIconDeploy } from './icon-deploy-worker.ts'
import { bindMessageWorker } from './message-client-worker.ts'

if (self.name === 'system-messages') bindMessageWorker()
else if (self.name === 'icon-deploy') bindIconDeploy()
else bindCatalogue()
