import { describeHandoff } from '../../testing/handoff-suite'
import { EEndingOrder, heldEndingScenario } from './held-ending-scenario'

describeHandoff(heldEndingScenario(EEndingOrder.BeforeIntake))
