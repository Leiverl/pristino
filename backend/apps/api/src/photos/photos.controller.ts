import {
  Body,
  Controller,
  Get,
  Param,
  ParseFilePipeBuilder,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { CreatePhotoDto } from './dto/create-photo.dto';
import { PhotosService } from './photos.service';

@Controller()
export class PhotosController {
  constructor(private readonly photosService: PhotosService) {}

  @Post('lots/:lotId/photos')
  create(
    @Param('lotId') lotId: string,
    @Body() dto: CreatePhotoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.photosService.create(lotId, dto, user);
  }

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
