import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  createRouteRequestSchema,
  idSchema,
  routeListSchema,
  routeSchema,
  updateRouteRequestSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { RoutesService } from './routes.service.js';

const idPipe = new ZodPipe(idSchema);

@Controller('routes')
export class RoutesController {
  constructor(private readonly routes: RoutesService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return z.encode(routeListSchema, {
      items: await this.routes.list(user.id),
    });
  }

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(createRouteRequestSchema))
    body: z.output<typeof createRouteRequestSchema>,
  ) {
    return z.encode(routeSchema, await this.routes.create(user.id, body));
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', idPipe) id: string) {
    return z.encode(routeSchema, await this.routes.get(user.id, id));
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(updateRouteRequestSchema))
    body: z.output<typeof updateRouteRequestSchema>,
  ) {
    return z.encode(routeSchema, await this.routes.update(user.id, id, body));
  }

  @Post(':id/activate')
  @HttpCode(200)
  async activate(
    @CurrentUser() user: AuthUser,
    @Param('id', idPipe) id: string,
  ) {
    return z.encode(routeSchema, await this.routes.activate(user.id, id));
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', idPipe) id: string) {
    await this.routes.remove(user.id, id);
  }
}
