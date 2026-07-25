import { Body, Controller, Post, ValidationPipe } from '@nestjs/common';
import { AssistantService } from './assistant.service';
import { AssistantChatRequestDto, AssistantChatResponseDto } from './dto/assistant-request.dto';

@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Post('chat')
  chat(
    @Body(new ValidationPipe({ whitelist: true, transform: true }))
    dto: AssistantChatRequestDto,
  ): Promise<AssistantChatResponseDto> {
    return this.assistantService.chat(dto);
  }
}
