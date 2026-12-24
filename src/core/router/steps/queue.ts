import { PLAN } from '@/shared/net/plan'
import { addItem } from '../edit'
import type { RouterStep } from '../presets'

/** Квест 8: простая очередь на сеть гостей. */
export const queueStep: RouterStep = (config) =>
  addItem(config, 'queues', { id: 'queue:1', name: PLAN.guestQueue, target: PLAN.guestNetwork, uploadLimit: PLAN.guestSpeed, downloadLimit: PLAN.guestSpeed, disabled: false, comment: '' })
