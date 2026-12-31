import dotenv from 'dotenv';
dotenv.config();

import Fastify from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';


export function buildFastify() {
  const isProduction = process.env.NODE_ENV === 'production';

  return Fastify({
    logger: isProduction
      ? {
          level: 'info',
        }
      : {
          level: 'info',
          transport: {
            targets: [
              {
                target: 'pino-pretty',
                level: 'info',
                options: {
                  colorize: true,
                  translateTime: 'SYS:standard',
                  ignore: 'pid,hostname',
                },
              },
            ],
          },
        },
  }).withTypeProvider<TypeBoxTypeProvider>();
}
