import type { DialogDef, Draft, WizardDef } from './types'

/**
 * Описание диалога или мастера со своим типом черновика: внутри описания поля проверяет TypeScript,
 * а в общий реестр оно попадает уже без этого типа.
 */
export const defineDialog = <D extends object>(def: DialogDef<D>): DialogDef => def as unknown as DialogDef<Draft>
export const defineWizard = <D extends object>(def: WizardDef<D>): WizardDef => def as unknown as WizardDef<Draft>
