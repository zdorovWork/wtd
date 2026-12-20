import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
} from "@nestjs/common";
import { NextStepBodyDto } from "../../session/next-step.dto";
import type { TNextStepResponse } from "../../session/present-next-step";
import { GamesService } from "./games.service";
import type { TGame } from "./types";

@Controller("games")
export class GamesController {
  constructor(
    @Inject(GamesService)
    private readonly gamesService: GamesService,
  ) {}

  @Get("activities/:slug")
  getActivity(@Param("slug") slug: string): Promise<TGame> {
    return this.gamesService.getActivity(slug);
  }

  @Post("next-step")
  @HttpCode(200)
  computeNextStep(@Body() body: NextStepBodyDto): Promise<TNextStepResponse> {
    return this.gamesService.computeNextStep(body);
  }
}
