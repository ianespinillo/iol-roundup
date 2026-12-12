import { Module } from '@nestjs/common';
import { RoundingService } from './rounding.service.js';

@Module({ providers: [RoundingService], exports: [RoundingService] })
export class RoundingModule {}
