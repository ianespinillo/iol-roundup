import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import {
  chatMessageListSchema,
  chatMessageRequestSchema,
  chatSessionListSchema,
  chatSessionSchema,
  chatStreamEventSchema,
  idSchema,
} from '@iol-roundup/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ChatService } from './chat.service.js';

const idPipe = new ZodPipe(idSchema);

@Controller('chat/sessions')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post()
  async create(@CurrentUser() user: AuthUser) {
    return z.encode(
      chatSessionSchema,
      await this.chat.createSession(user.id),
    );
  }

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return z.encode(chatSessionListSchema, {
      items: await this.chat.listSessions(user.id),
    });
  }

  @Get(':id/messages')
  async messages(
    @CurrentUser() user: AuthUser,
    @Param('id', idPipe) id: string,
  ) {
    return z.encode(chatMessageListSchema, {
      items: await this.chat.listMessages(user.id, id),
    });
  }

  /** Answers with server-sent events, one `chatStreamEventSchema` per `data:`. */
  @Post(':id/messages')
  async send(
    @CurrentUser() user: AuthUser,
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(chatMessageRequestSchema))
    body: z.output<typeof chatMessageRequestSchema>,
    @Res() response: Response,
  ): Promise<void> {
    const abort = new AbortController();
    response.on('close', () => abort.abort());
    const events = await this.chat.send(
      user.id,
      id,
      body.content,
      abort.signal,
    );

    response.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();
    // Read to the end even if the client left, so the answer is stored.
    for await (const event of events) {
      if (!response.writableEnded && !response.destroyed) {
        const data = JSON.stringify(z.encode(chatStreamEventSchema, event));
        response.write(`data: ${data}\n\n`);
      }
    }
    response.end();
  }
}
