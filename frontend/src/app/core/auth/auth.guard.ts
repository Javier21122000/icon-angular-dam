import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  return auth.getToken()
    ? true
    : inject(Router).createUrlTree(['/login'], {
        queryParams: { returnUrl: state.url },
      });
};

/** Solo destinazioni interne della sezione protetta, mai URL esterni. */
export function loginDestination(value: string | null): string {
  return value && /^\/assets(?:[/?#]|$)/.test(value) && !/[\\\r\n]/.test(value) ? value : '/assets';
}
