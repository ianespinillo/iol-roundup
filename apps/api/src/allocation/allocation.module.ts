import { Module } from '@nestjs/common';
import {
  INVESTMENT_ALLOCATOR,
  NoopInvestmentAllocator,
} from './investment-allocator.js';

/** Stage 3 replaces the class behind the token. */
@Module({
  providers: [
    { provide: INVESTMENT_ALLOCATOR, useClass: NoopInvestmentAllocator },
  ],
  exports: [INVESTMENT_ALLOCATOR],
})
export class AllocationModule {}
