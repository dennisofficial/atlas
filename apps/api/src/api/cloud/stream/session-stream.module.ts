import { Module } from '@nestjs/common'
import { HealthModule } from '../../platform/health/health.module'
import { ControlPlaneModule } from '../../platform/sessions/control-plane.module'
import { SessionStreamRouter } from './session-stream.router'

@Module({ imports: [HealthModule, ControlPlaneModule], providers: [SessionStreamRouter] })
export class SessionStreamModule {}
