import { Component, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, catchError, EMPTY, exhaustMap, finalize, tap } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import { loginDestination } from '../../core/auth/auth.guard';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
})
export class LoginPage {
  private element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly submitted = new Subject<void>();
  readonly loading = signal(false);
  readonly error = signal('');
  readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(254)],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(128)],
    }),
  });

  constructor() {
    this.submitted
      .pipe(
        exhaustMap(() => {
          this.loading.set(true);
          this.error.set('');
          const { email, password } = this.form.getRawValue();
          return this.auth.login(email, password).pipe(
            tap(() => {
              this.form.controls.password.reset();
              void this.router.navigateByUrl(
                loginDestination(this.route.snapshot.queryParamMap.get('returnUrl')),
              );
            }),
            catchError((error: unknown) => {
              this.form.controls.password.reset();
              this.error.set(apiErrorMessage(error, true));
              return EMPTY;
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  submit() {
    if (this.loading()) return;
    this.form.markAllAsTouched();
    if (this.form.valid) this.submitted.next();
    else {
      const name = this.form.controls.email.invalid ? 'email' : 'password';
      this.element.nativeElement.querySelector<HTMLInputElement>(`#${name}`)?.focus();
    }
  }
}
