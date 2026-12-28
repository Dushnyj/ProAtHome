import { failure } from '../messages.ts'

import { createWorker as createIconWorker } from './worker-factory.ts'
export { createIconWorker }

export type WorkerFailure = { kind:'error'; name:string; ru:string; en:string }

// Commands are sequential. A failed worker cannot be reused, even if it
// failed between PREPARE and COMMIT while another mod was being validated.
export function datWorker<Request, Response>(name:'icon-deploy'|'system-messages',
  stopped:Error, label:{ru:string;en:string}) {
  const worker = createIconWorker(name)
  let failed = false
  let rejectCurrent: ((reason:unknown) => void) | undefined
  const stop = (event: Event) => {
    event.preventDefault()
    failed = true
    rejectCurrent?.(stopped)
  }
  worker.onmessageerror = stop
  worker.onerror = stop
  function send(request:Request) {
    return new Promise<Response>((resolve,reject) => {
      if (failed || rejectCurrent) throw stopped
      rejectCurrent = reject
      worker.onmessage = ({ data }: MessageEvent<Response | WorkerFailure>) => {
        rejectCurrent = undefined
        if (!isFailure(data)) return resolve(data)
        failed = true
        if (data.name !== 'Error') return reject(new DOMException(data.en,data.name))
        reject(failure(label.ru + ': ' + data.ru, label.en + ': ' + data.en))
      }
      worker.postMessage(request)
    })
  }
  return { send, close:() => worker.terminate() }
}

function isFailure(data:unknown): data is WorkerFailure {
  return !!data && typeof data === 'object' && 'kind' in data && data.kind === 'error'
}
