import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(helmet());

  // CORS: solo la web de Producción (frontend-produccion) puede llamar desde el navegador.
  // La app móvil no usa CORS, así que no se ve afectada.
  const origenesWeb = (process.env.WEB_URL ?? 'http://localhost:3009')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: origenesWeb,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Valida y transforma automáticamente los DTOs
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }),
  );

  const port = process.env.PORT ?? 3008;
  await app.listen(port);
  console.log(`🌱 backend-produccion escuchando en el puerto ${port}`);
}
bootstrap();