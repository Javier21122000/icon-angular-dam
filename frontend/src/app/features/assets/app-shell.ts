import { Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
@Component({
  standalone: true,
  imports: [RouterLink, RouterOutlet],
  template: `<a class="skip" href="#workspace">Vai al contenuto</a>
    <div class="shell">
      <aside>
        <a class="wordmark" routerLink="/assets"
          >ICON<span class="brand-mark" aria-hidden="true"></span
        ></a>
        <p class="descriptor">Photographic workspace</p>
        <nav aria-label="Navigazione principale">
          <a routerLink="/assets" class="nav-active">▦ <span>Libreria fotografica</span></a>
        </nav>
        <div class="account">
          <span class="avatar" aria-hidden="true">{{ auth.user()?.displayName?.slice(0, 1) }}</span>
          <div>
            <strong>{{ auth.user()?.displayName }}</strong><button (click)="auth.logout()">
              Esci dallo spazio
            </button>
          </div>
        </div>
      </aside>
      <div class="workspace">
        <header class="topbar">
          <span>Il tuo archivio, a fuoco.</span><span>ICON / Studio</span>
        </header>
        <main id="workspace" tabindex="-1"><router-outlet /></main>
      </div>
    </div>`,
  styles: `
    .shell {
      display: grid;
      grid-template-columns: 240px minmax(0, 1fr);
      min-height: 100dvh;
    }
    aside {
      padding: 36px 24px;
      background: var(--paper);
      border-right: 1px solid var(--line);
      display: flex;
      flex-direction: column;
      position: sticky;
      top: 0;
      height: 100dvh;
      box-sizing: border-box;
    }
    .wordmark {
      font-size: 36px;
      letter-spacing: -3px;
      font-weight: 800;
      text-decoration: none;
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .descriptor {
      font-size: 12px;
      color: var(--muted);
      margin: 12px 0 64px;
    }
    nav a {
      display: flex;
      gap: 12px;
      padding: 14px 12px;
      text-decoration: none;
      font-size: 14px;
      border-radius: 8px;
      background: var(--ground);
    }
    .account {
      margin-top: auto;
      display: flex;
      gap: 12px;
      align-items: center;
      font-size: 13px;
    }
    .account strong {
      display: block;
    }
    .account button {
      background: transparent;
      border: 0;
      padding: 0;
      min-height: 36px;
      color: var(--muted);
      font-size: 12px;
    }
    .avatar {
      border-radius: 50%;
      background: var(--ground);
      padding: 12px;
    }
    .topbar {
      display: flex;
      justify-content: space-between;
      padding: 24px 40px;
      border-bottom: 1px solid var(--line);
      font-size: 12px;
      color: var(--muted);
    }
    main {
      padding: 40px;
      max-width: 1700px;
      margin: auto;
    }
    .skip {
      position: fixed;
      top: -100px;
      z-index: 100;
      background: white;
      padding: 16px;
    }
    .skip:focus {
      top: 8px;
    }
    @media (max-width: 900px) {
      .shell {
        grid-template-columns: 1fr;
      }
      aside {
        position: static;
        height: auto;
        padding: 20px;
        flex-direction: row;
        align-items: center;
        gap: 24px;
        border-bottom: 1px solid var(--line);
      }
      .descriptor,
      nav,
      .avatar {
        display: none;
      }
      .account {
        margin: 0 0 0 auto;
        min-width: 0;
      }
      .account strong {
        max-width: 130px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .topbar {
        padding: 16px 20px;
      }
      main {
        padding: 24px 20px;
      }
      .wordmark {
        font-size: 28px;
      }
    }
  `,
})
export class AppShell {
  readonly auth = inject(AuthService);
}
