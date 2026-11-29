import { Component, ElementRef, HostListener, inject, viewChild } from '@angular/core';
import { Router, NavigationEnd, RouterLink, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { UploadService } from './upload.service';
import { AnalysisService } from './analysis.service';
import { Icon } from '../../shared/icon';
import { AuthService } from '../../core/auth/auth.service';
import { OnboardingTour } from './onboarding-tour';
import { HelpMenu } from './help-menu';
@Component({
  standalone: true,
  imports: [RouterLink, RouterOutlet, Icon, OnboardingTour, HelpMenu],
  template: `<a class="skip" href="#workspace">Vai al contenuto</a>
    <div class="shell">
      <header class="workbar">
        <a class="wordmark" routerLink="/assets" translate="no"
          >ICON<span class="studio-label">Photographic workspace</span></a
        >
        <nav aria-label="Navigazione principale">
          <a routerLink="/assets" class="nav-active">Libreria</a>
        </nav>
        <div class="account">
          <app-help-menu (guideRequested)="tour.start()" />
          <details class="profile" #profile (keydown.escape)="profile.open = false">
            <summary aria-label="Profilo e sessione">
              <app-icon name="user" /><span>Profilo</span>
            </summary>
            <div>
              <p>Sessione attiva</p>
              <button class="quiet" (click)="auth.logout()">
                <app-icon name="logout" />Esci dallo spazio
              </button>
            </div>
          </details>
        </div>
      </header>
      <main id="workspace" tabindex="-1"><router-outlet /></main>
    </div>
    <app-onboarding-tour #tour />`,
  styles: `
    .profile {
      position: relative;
    }
    .profile summary {
      display: flex;
      align-items: center;
      gap: 8px;
      list-style: none;
      cursor: pointer;
      min-height: 44px;
      padding: 10px 14px;
      border: 1px solid var(--line);
      border-radius: 10px;
    }
    .profile summary::-webkit-details-marker {
      display: none;
    }
    .profile > div {
      position: absolute;
      right: 0;
      top: calc(100% + 8px);
      padding: 16px;
      width: 220px;
      z-index: 40;
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 14px;
      box-shadow: 0 12px 36px #0002;
    }
    .profile p {
      color: var(--muted);
    }

    .shell {
      min-height: 100dvh;
    }
    .workbar {
      height: 80px;
      display: flex;
      align-items: center;
      gap: 56px;
      padding: 0 40px;
      border-bottom: 1px solid var(--line);
      background: var(--paper);
    }
    .wordmark {
      display: flex;
      align-items: center;
      gap: 22px;
      font-size: 36px;
      letter-spacing: -3px;
      font-weight: 800;
      text-decoration: none;
    }
    .studio-label {
      font-size: 11px;
      font-weight: 400;
      letter-spacing: 0;
      max-width: 90px;
      line-height: 1.5;
      color: var(--muted);
    }
    nav a {
      display: flex;
      align-items: center;
      min-height: 44px;
      text-decoration: none;
      border-bottom: 2px solid var(--ink);
    }
    .account {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      font-size: 12px;
    }
    .account strong {
      font-weight: 400;
      max-width: 180px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .account button {
      font-size: 12px;
    }
    main {
      max-width: 1640px;
      padding: 32px 40px;
      margin: auto;
      min-width: 0;
    }
    @media (min-width: 1001px) {
      main:has(app-review-workspace) {
        height: calc(100dvh - 80px);
        padding: 16px 24px;
        overflow: hidden;
      }
    }
    .skip {
      position: fixed;
      top: -100px;
      z-index: 100;
      background: var(--paper);
      padding: 16px;
    }
    .skip:focus {
      top: 8px;
    }
    @media (max-width: 760px) {
      .workbar {
        height: 72px;
        padding: 0 20px;
        gap: 24px;
      }
      .studio-label,
      nav,
      .account strong {
        display: none;
      }
      .wordmark {
        font-size: 32px;
      }
      .account {
        gap: 8px;
      }
      main {
        padding: 24px 16px;
      }
      .account button {
        font-size: 11px;
        padding: 10px;
      }
    }
  `,
})
export class AppShell {
  readonly auth = inject(AuthService);
  private profile = viewChild<ElementRef<HTMLDetailsElement>>('profile');
  @HostListener('document:click', ['$event']) closeProfileOutside(event: Event) {
    const menu = this.profile()?.nativeElement;
    if (menu && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
  }

  private queue = inject(UploadService);
  private analysis = inject(AnalysisService);
  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (
      this.queue.items().some((item) => !['done', 'error'].includes(item.state)) ||
      Object.values(this.analysis.tasks()).some((task) =>
        ['queued', 'paused', 'processing'].includes(task.phase),
      )
    ) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  constructor() {
    const router = inject(Router);
    let path = router.url.split('?')[0];
    router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        const profile = this.profile()?.nativeElement;
        if (profile) profile.open = false;
        const next = event.urlAfterRedirects.split('?')[0];
        if (next !== path)
          requestAnimationFrame(() =>
            document.getElementById('workspace')?.focus({ preventScroll: true }),
          );
        path = next;
      });
  }
}
