import { Component, inject, signal } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { PlayerService } from '../../shared/services/player.service';

/** Lecteur fixe en bas de l'écran (L1, L2) avec sa file d'attente (L3). */
@Component({
  selector: 'app-player-bar',
  imports: [CdkDropList, CdkDrag, CdkDragHandle],
  templateUrl: './player-bar.html',
  styleUrl: './player-bar.css',
})
export class PlayerBarComponent {
  readonly player = inject(PlayerService);
  readonly queueOpen = signal(false);

  /** Barre de progression : l'utilisateur clique ou fait glisser le curseur. */
  onSeek(event: Event): void {
    this.player.seek(Number((event.target as HTMLInputElement).value));
  }

  onVolume(event: Event): void {
    this.player.setVolume(Number((event.target as HTMLInputElement).value));
  }

  /** Glisser-déposer dans la file : le service déplace le morceau. */
  onDrop(event: CdkDragDrop<unknown>): void {
    this.player.move(event.previousIndex, event.currentIndex);
  }

  /** Affiche des secondes sous la forme m:ss. */
  formatTime(seconds: number): string {
    const total = Math.floor(seconds || 0);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
}
