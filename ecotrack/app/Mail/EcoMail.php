<?php
namespace App\Mail;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\{Content, Envelope};
use Illuminate\Queue\SerializesModels;

class EcoMail extends Mailable implements ShouldQueue {
    use Queueable, SerializesModels;
    public function __construct(public string $title, public string $body) {}
    public function envelope(): Envelope { return new Envelope(subject: $this->title . ' — EcoTrack'); }
    public function content(): Content { return new Content(htmlString: '<p>' . nl2br(e($this->body)) . '</p>'); }
}
