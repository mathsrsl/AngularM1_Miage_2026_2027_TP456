import { AfterViewInit, Component, ElementRef, input, output, viewChild } from '@angular/core';

/**
 * Modale de confirmation réutilisable (F4, §2.3).
 * Le parent l'affiche avec @if et reçoit "confirmed" ou "cancelled".
 */
@Component({
  selector: 'app-confirm-dialog',
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.css',
  host: {
    // Échap ferme la modale, comme une boîte de dialogue classique.
    '(document:keydown.escape)': 'cancel()',
  },
})
export class ConfirmDialogComponent implements AfterViewInit {
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input('Confirmer');

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');

  ngAfterViewInit(): void {
    // Le focus va sur « Annuler » : la touche Entrée ne supprime pas par erreur.
    this.cancelButton()?.nativeElement.focus();
  }

  confirm(): void {
    console.debug('[ConfirmDialog] Action confirmée');
    this.confirmed.emit();
  }

  cancel(): void {
    console.debug('[ConfirmDialog] Action annulée');
    this.cancelled.emit();
  }
}
