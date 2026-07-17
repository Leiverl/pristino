import { Body, Controller, Get, Param, Post } from '@nestjs/common';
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
