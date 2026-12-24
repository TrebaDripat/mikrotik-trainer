import { Coffee, FlaskConical, KeyRound, LibraryBig, Package, Percent, ScanEye, ShieldCheck, SlidersHorizontal, Snail, SpellCheck, Store, TextSearch, Theater, UserCheck, type LucideIcon } from 'lucide-react'
import type { ChangeId } from './changes'
import type { StageId } from './logic'

export const STAGE_ICON: Record<StageId, LucideIcon> = { lint: TextSearch, leaks: ScanEye, test: FlaskConical, build: Package, scan: ShieldCheck, staging: Theater, approve: UserCheck, prod: Store }
export const CHANGE_ICON: Record<ChangeId, LucideIcon> = { mug: Coffee, typo: SpellCheck, discount: Percent, password: KeyRound, library: LibraryBig, setting: SlidersHorizontal, slow: Snail }
