import { createGateway } from '@ai-sdk/gateway'
import { Module } from '@nestjs/common'
import { DictationRouter } from './dictation.router'
import {
  DICTATION_TOKEN_MINTER,
  DictationService,
  type DictationTokenMinter,
} from './dictation.service'

const userGatewayMinter: DictationTokenMinter = ({ apiKey, model }) =>
  createGateway({ apiKey }).experimental_transcription.getToken({ model })

@Module({
  providers: [
    DictationRouter,
    DictationService,
    { provide: DICTATION_TOKEN_MINTER, useValue: userGatewayMinter },
  ],
})
export class DictationModule {}
