import { Module } from '@nestjs/common';
import { AuthClient } from './auth.client';
import { ErpClient } from './erp.client';

@Module({
  providers: [AuthClient, ErpClient],
  exports: [AuthClient, ErpClient],
})
export class ExternosModule {}
