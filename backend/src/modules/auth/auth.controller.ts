import type { Request, Response } from 'express';
import { asyncHandler } from '@/shared/utils/async-handler';
import { respond } from '@/shared/utils/respond';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import type {
  LoginDto,
  RefreshDto,
  RegisterDto,
  changePasswordSchema,
  passwordResetCodeSchema,
  resetPasswordSchema,
} from './auth.schema';
import type { z } from 'zod';

export class AuthController {
  private readonly service = new AuthService();
  private readonly passwords = new PasswordService();

  register = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const user = await this.service.register(req.body as RegisterDto, req.user!);
    respond(res, user, 201);
  });

  login = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const tokens = await this.service.login(req.body as LoginDto);
    respond(res, tokens);
  });

  refresh = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { refreshToken } = req.body as RefreshDto;
    const tokens = await this.service.refresh(refreshToken);
    respond(res, tokens);
  });

  me = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const data = await this.service.me(req.user!.id);
    respond(res, data);
  });

  /** A director's one-time code for someone of their school, shown once. */
  resetCode = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { identifier } = req.body as z.infer<typeof passwordResetCodeSchema>;
    respond(res, await this.passwords.generateCode(req.user!, identifier), 201);
  });

  /** Public: the code is the permission. */
  resetPassword = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { identifier, code, password } = req.body as z.infer<typeof resetPasswordSchema>;
    await this.passwords.resetWithCode(identifier, code, password);
    res.status(204).send();
  });

  /** The person's own password: their session goes on with fresh tokens, the others end. */
  changePassword = asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const { currentPassword, password } = req.body as z.infer<typeof changePasswordSchema>;
    await this.passwords.change(req.user!.id, currentPassword, password);
    respond(res, await this.service.issueTokensFor(req.user!.id));
  });

  logout = asyncHandler(async (_req: Request, res: Response): Promise<void> => {
    // stateless JWT — le client supprime le token
    // plus tard : blacklist Redis
    res.status(204).send();
  });
}
