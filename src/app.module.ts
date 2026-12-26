import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RegistrosModule } from './modules/registros/registros.module';
import { RendimientoModule } from './modules/rendimiento/rendimiento.module';
import { EstadoModule } from './modules/estado/estado.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST'),
        port: Number(config.get('DB_PORT') ?? 5432),
        username: config.get<string>('DB_USERNAME'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME'),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        synchronize: false, // la estructura de la base la maneja el ERP
        // Base en la nube (DigitalOcean): exige SSL. En local queda apagado.
        ssl: config.get('DB_SSL') === 'true' ? { rejectUnauthorized: false } : false,
        // Conexiones que este backend mantiene abiertas (la base en la nube tiene un límite total)
        extra: { max: Number(config.get('DB_POOL_MAX') ?? 10) },
      }),
    }),
    RegistrosModule,
    RendimientoModule,
    EstadoModule,
  ],
})
export class AppModule {}
