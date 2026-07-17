import {
  Controller,
  Get,
  Param,
  ParseFilePipeBuilder,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PhotosService } from './photos.service';

@Controller()
export class PhotosController {
  constructor(private readonly photosService: PhotosService) {}

  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Post('lots/:lotId/photos/upload')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  upload(
    @Param('lotId') lotId: string,
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addFileTypeValidator({ fileType: /(jpeg|jpg|png)$/ })
        .addMaxSizeValidator({ maxSize: 10 * 1024 * 1024 })
        .build(),
    )
    file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.photosService.upload(lotId, file, user);
  }

  @Get('lots/:lotId/photos')
  listByLot(
    @Param('lotId') lotId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.photosService.listByLot(lotId, user);
  }

  @Get('photos/:id')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.photosService.findOne(id, user);
  }
}
