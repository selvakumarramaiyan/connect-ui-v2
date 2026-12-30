import { Component, computed, input, output, signal } from '@angular/core';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DocumentMsa } from '../document-msa/document-msa';
import { DocumentSow } from '../document-sow/document-sow';
import { DocumentSop } from '../document-sop/document-sop';
import { DocumentOther } from '../document-other/document-other';

type DocumentStep = 'msa' | 'sow' | 'sop' | 'other';

@Component({
  selector: 'app-document-landing',
  standalone: true,
  imports: [ToastModule, ConfirmDialogModule, DocumentMsa, DocumentSow, DocumentSop, DocumentOther],
  providers: [MessageService, ConfirmationService],
  templateUrl: './document-landing.html',
  styleUrl: './document-landing.scss'
})
export class DocumentLanding {
  // Component Inputs
  readonly clientId = input<number>(0);
  readonly clientName = input<string>('');
  readonly readOnly = input<boolean>(false);
  readonly completed = output<void>();

  // Wizard Steps
  readonly steps: { id: DocumentStep; label: string; icon: string }[] = [
    { id: 'msa', label: 'MSA', icon: 'pi pi-file' },
    { id: 'sow', label: 'SOW', icon: 'pi pi-file-edit' },
    { id: 'sop', label: 'SOP', icon: 'pi pi-list-check' },
    { id: 'other', label: 'Other Documents', icon: 'pi pi-folder-open' }
  ];

  // Wizard State
  readonly currentStep = signal(0);
  readonly activeStep = computed(() => this.steps[this.currentStep()].id);

  // Navigation
  goToStep(index: number): void {
    if (index < 0 || index >= this.steps.length) return;
    this.currentStep.set(index);
  }

  nextStep(): void {
    this.currentStep.update(step => Math.min(step + 1, this.steps.length - 1));
  }

  previousStep(): void {
    this.currentStep.update(step => Math.max(step - 1, 0));
  }

  finish(): void {
    if (this.currentStep() !== this.steps.length - 1) return;

    // Reset Documents stepper.
    this.currentStep.set(0);

    // Navigate to Work Force tab in the Workspace.
    this.completed.emit();
  }
}
