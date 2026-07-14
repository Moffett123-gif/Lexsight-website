import { z } from "zod";

export const SignupBody = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const LoginBody = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const SetFavoriteBody = z.object({
  isFavorite: z.boolean(),
});

export type SignupBody = z.infer<typeof SignupBody>;
export type LoginBody = z.infer<typeof LoginBody>;
export type SetFavoriteBody = z.infer<typeof SetFavoriteBody>;
