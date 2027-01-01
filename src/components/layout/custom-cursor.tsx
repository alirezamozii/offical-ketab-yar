'use client';

import { useEffect, useRef } from 'react';

const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="switch"], input, textarea, select, label, summary, [data-cursor="pointer"]';

// Optimized potrace-vectorized paths from video-studio/assets/cursor-normal.png & cursor-click.png
const NORMAL_OUTER = "M 409 336 C 407 337 404 337 403 336 C 401 336 399 337 396 338 C 393 340 389 341 388 342 C 380 344 364 363 362 371 C 361 374 360 377 359 378 C 358 381 357 410 359 412 C 360 413 362 425 362 434 C 362 437 363 439 364 440 C 365 441 366 450 366 460 C 366 464 367 467 368 468 C 369 469 369 471 371 490 C 372 497 373 503 374 505 C 374 506 375 512 376 519 C 376 526 377 532 378 532 C 379 533 379 538 381 552 C 381 555 382 558 382 560 C 382 561 383 563 383 566 C 384 568 384 573 385 577 C 386 580 387 586 387 589 C 387 592 387 595 388 596 C 389 597 390 604 391 610 C 391 617 392 623 393 623 C 393 624 394 631 396 649 C 397 656 398 661 399 662 C 399 663 400 669 401 675 C 401 681 402 687 402 689 C 403 690 404 696 405 703 C 405 710 406 716 407 718 C 408 720 410 734 410 740 C 410 741 410 743 411 744 C 412 744 412 746 412 748 C 412 750 413 755 413 757 C 414 760 415 767 416 772 C 416 776 418 784 418 788 C 419 792 420 798 420 801 C 420 804 420 807 421 808 C 422 808 422 810 422 812 C 422 814 423 818 423 820 C 424 823 425 829 426 835 C 426 840 427 845 428 846 C 428 848 429 854 430 861 C 430 868 431 873 432 874 C 432 875 433 880 434 887 C 434 893 435 899 436 900 C 436 901 437 908 438 914 C 439 921 439 927 440 927 C 441 928 441 934 443 947 C 443 953 443 954 449 965 C 454 975 465 987 472 990 C 474 991 476 992 477 992 C 479 995 499 997 506 997 C 516 996 525 994 527 993 C 528 992 530 991 532 990 C 537 987 550 976 553 970 C 554 968 557 962 559 959 C 562 955 565 950 566 948 C 567 946 569 943 570 942 C 571 940 572 938 573 937 C 573 936 575 933 577 929 C 583 920 584 919 586 914 C 588 912 590 907 592 905 C 594 903 595 900 595 899 C 595 899 595 898 596 898 C 597 898 598 897 598 895 C 599 894 601 890 602 888 C 607 881 608 880 610 875 C 611 873 613 871 613 870 C 614 869 615 868 615 868 C 615 867 621 857 624 853 C 626 851 627 848 628 847 C 628 846 629 844 630 843 C 631 842 632 841 632 841 C 632 840 634 836 636 833 C 638 830 640 827 640 826 C 640 826 645 818 649 812 C 650 810 652 807 653 806 C 653 804 654 802 655 801 C 656 800 657 799 657 799 C 657 798 658 797 659 795 C 660 794 662 790 664 787 C 666 784 668 782 669 782 C 669 782 670 781 671 780 C 672 777 682 769 685 769 C 686 769 687 768 689 767 C 690 766 693 765 695 765 C 697 765 699 764 701 764 C 702 763 706 762 711 761 C 716 761 721 760 723 759 C 726 758 730 757 740 756 C 742 756 745 755 747 755 C 749 754 753 753 760 752 C 762 752 765 751 765 751 C 766 750 769 750 771 750 C 774 750 776 750 777 749 C 777 748 779 748 782 748 C 784 748 786 748 787 747 C 787 746 790 746 793 746 C 796 746 799 746 800 745 C 800 744 802 744 803 744 C 805 744 808 743 811 742 C 813 741 816 741 818 741 C 819 742 821 742 821 741 C 822 740 824 740 825 740 C 827 740 830 739 832 739 C 833 738 838 737 843 736 C 848 736 852 735 853 734 C 854 734 859 733 864 733 C 869 732 874 731 876 731 C 877 729 879 729 892 728 C 895 727 898 726 900 726 C 901 726 903 725 905 725 C 910 724 913 723 916 722 C 917 722 919 721 921 720 C 923 719 926 718 927 717 C 929 716 930 715 931 715 C 931 715 934 713 936 710 C 939 707 942 705 942 705 C 943 704 944 703 944 702 C 944 701 945 699 946 699 C 947 698 948 696 948 695 C 948 694 949 692 950 690 C 951 688 952 685 952 684 C 952 682 952 681 953 681 C 953 680 954 673 954 665 C 954 650 953 648 949 641 C 949 639 948 638 948 637 C 948 636 947 634 946 633 C 937 621 929 615 911 606 C 908 604 905 603 905 602 C 904 602 901 600 897 598 C 894 596 890 594 890 594 C 890 593 886 591 882 589 C 878 587 873 584 870 583 C 868 581 866 580 866 580 C 865 580 854 574 853 572 C 852 572 850 571 849 571 C 847 570 846 570 846 569 C 846 569 844 567 842 566 C 839 565 837 563 837 562 C 836 562 835 561 835 561 C 833 561 830 559 815 551 C 813 551 812 549 811 548 C 810 548 809 547 808 547 C 807 547 796 541 795 539 C 794 538 793 538 792 538 C 791 538 789 537 787 535 C 785 533 783 532 782 532 C 781 532 775 529 771 526 C 769 525 768 524 767 524 C 767 524 764 523 762 521 C 759 519 757 518 756 518 C 756 518 754 517 753 516 C 751 515 747 512 743 510 C 740 508 735 506 733 504 C 724 500 722 498 717 496 C 711 492 708 491 704 488 C 701 487 698 485 697 484 C 696 484 693 482 691 480 C 688 479 685 477 683 476 C 681 475 679 474 679 473 C 678 473 677 472 676 472 C 675 472 673 471 672 470 C 670 469 667 467 665 466 C 663 466 659 463 656 461 C 653 460 651 458 650 458 C 650 458 648 456 645 455 C 642 453 639 451 639 451 C 638 451 636 450 635 449 C 634 448 631 447 630 446 C 624 443 610 435 609 434 C 608 434 607 433 607 433 C 606 433 602 431 597 428 C 592 425 588 422 586 422 C 585 421 584 420 584 419 C 583 419 582 418 581 418 C 580 418 578 417 577 416 C 576 415 572 413 570 412 C 565 410 557 405 547 399 C 545 398 541 396 538 395 C 535 393 533 391 533 390 C 532 390 531 389 530 389 C 530 389 527 388 524 386 C 522 385 518 383 516 382 C 507 377 500 373 499 372 C 499 371 498 371 497 371 C 496 371 494 370 494 369 C 493 368 491 367 491 367 C 490 367 488 366 485 364 C 483 362 480 361 480 361 C 479 361 477 360 476 359 C 475 358 473 357 473 357 C 472 357 469 355 465 353 C 442 339 421 332 409 336";
const CLICK_OUTER = "M 506 35 C 499 37 488 45 488 48 C 488 48 487 50 486 51 C 484 53 482 59 482 63 C 482 65 482 67 481 68 C 481 68 480 74 480 82 C 479 94 478 104 476 133 C 473 170 474 175 481 186 C 484 190 494 198 497 198 C 498 198 499 199 500 200 C 503 201 520 202 523 200 C 524 199 526 198 528 198 C 539 195 549 180 549 165 C 549 161 550 157 550 155 C 551 153 552 146 553 128 C 553 110 554 102 555 100 C 556 98 556 94 556 88 C 556 82 556 78 557 78 C 558 77 558 66 557 65 C 556 65 556 64 556 62 C 556 61 555 59 555 57 C 554 56 553 55 553 54 C 553 53 552 51 551 51 C 550 50 549 48 549 48 C 549 46 543 40 541 40 C 541 40 540 39 539 38 C 535 34 514 32 506 35 M 209 130 C 205 132 201 134 200 135 C 185 145 184 177 197 191 C 199 193 203 197 205 201 C 208 204 211 207 212 208 C 213 209 215 211 216 213 C 218 215 220 218 222 220 C 224 222 227 225 228 228 C 230 230 233 233 234 235 C 236 236 239 240 241 242 C 243 244 246 248 248 250 C 249 251 252 254 254 257 C 260 265 268 271 275 271 C 277 271 278 271 279 272 C 279 273 282 273 286 273 C 289 273 292 273 293 272 C 293 271 294 271 296 271 C 300 271 318 259 318 256 C 318 256 319 253 320 252 C 323 246 323 223 319 218 C 318 215 317 213 316 212 C 316 210 312 207 309 203 C 306 199 303 196 303 195 C 303 195 302 193 300 192 C 298 190 293 185 289 180 C 285 175 281 171 280 170 C 279 169 278 167 278 167 C 278 166 276 164 275 162 C 273 161 269 157 267 153 C 258 143 248 133 243 131 C 241 130 239 129 238 128 C 237 125 215 127 209 130 M 409 336 C 407 337 404 337 403 336 C 401 336 399 337 396 338 C 393 340 389 341 388 342 C 380 344 364 363 362 371 C 361 374 360 377 359 378 C 358 381 357 410 359 412 C 360 413 362 425 362 434 C 362 437 363 439 364 440 C 365 441 366 450 366 460 C 366 464 367 467 368 468 C 369 469 369 471 371 490 C 372 497 373 503 374 505 C 374 506 375 512 376 519 C 376 526 377 532 378 532 C 379 533 379 538 381 552 C 381 555 382 558 382 560 C 382 561 383 563 383 566 C 384 568 384 573 385 577 C 386 580 387 586 387 589 C 387 592 387 595 388 596 C 389 597 390 604 391 610 C 391 617 392 623 393 623 C 393 624 394 631 396 649 C 397 656 398 661 399 662 C 399 663 400 669 401 675 C 401 681 402 687 402 689 C 403 690 404 696 405 703 C 405 710 406 716 407 718 C 408 720 410 734 410 740 C 410 741 410 743 411 744 C 412 744 412 746 412 748 C 412 750 413 755 413 757 C 414 760 415 767 416 772 C 416 776 418 784 418 788 C 419 792 420 798 420 801 C 420 804 420 807 421 808 C 422 808 422 810 422 812 C 422 814 423 818 423 820 C 424 823 425 829 426 835 C 426 840 427 845 428 846 C 428 848 429 854 430 861 C 430 868 431 873 432 874 C 432 875 433 880 434 887 C 434 893 435 899 436 900 C 436 901 437 908 438 914 C 439 921 439 927 440 927 C 441 928 441 934 443 947 C 443 953 443 954 449 965 C 454 975 465 987 472 990 C 474 991 476 992 477 992 C 479 995 499 997 506 997 C 516 996 525 994 527 993 C 528 992 530 991 532 990 C 537 987 550 976 553 970 C 554 968 557 962 559 959 C 562 955 565 950 566 948 C 567 946 569 943 570 942 C 571 940 572 938 573 937 C 573 936 575 933 577 929 C 583 920 584 919 586 914 C 588 912 590 907 592 905 C 594 903 595 900 595 899 C 595 899 595 898 596 898 C 597 898 598 897 598 895 C 599 894 601 890 602 888 C 607 881 608 880 610 875 C 611 873 613 871 613 870 C 614 869 615 868 615 868 C 615 867 621 857 624 853 C 626 851 627 848 628 847 C 628 846 629 844 630 843 C 631 842 632 841 632 841 C 632 840 634 836 636 833 C 638 830 640 827 640 826 C 640 826 645 818 649 812 C 650 810 652 807 653 806 C 653 804 654 802 655 801 C 656 800 657 799 657 799 C 657 798 658 797 659 795 C 660 794 662 790 664 787 C 666 784 668 782 669 782 C 669 782 670 781 671 780 C 672 777 682 769 685 769 C 686 769 687 768 689 767 C 690 766 693 765 695 765 C 697 765 699 764 701 764 C 702 763 706 762 711 761 C 716 761 721 760 723 759 C 726 758 730 757 740 756 C 742 756 745 755 747 755 C 749 754 753 753 760 752 C 762 752 765 751 765 751 C 766 750 769 750 771 750 C 774 750 776 750 777 749 C 777 748 779 748 782 748 C 784 748 786 748 787 747 C 787 746 790 746 793 746 C 796 746 799 746 800 745 C 800 744 802 744 803 744 C 805 744 808 743 811 742 C 813 741 816 741 818 741 C 819 742 821 742 821 741 C 822 740 824 740 825 740 C 827 740 830 739 832 739 C 833 738 838 737 843 736 C 848 736 852 735 853 734 C 854 734 859 733 864 733 C 869 732 874 731 876 731 C 877 729 879 729 892 728 C 895 727 898 726 900 726 C 901 726 903 725 905 725 C 910 724 913 723 916 722 C 917 722 919 721 921 720 C 923 719 926 718 927 717 C 929 716 930 715 931 715 C 931 715 934 713 936 710 C 939 707 942 705 942 705 C 943 704 944 703 944 702 C 944 701 945 699 946 699 C 947 698 948 696 948 695 C 948 694 949 692 950 690 C 951 688 952 685 952 684 C 952 682 952 681 953 681 C 953 680 954 673 954 665 C 954 650 953 648 949 641 C 949 639 948 638 948 637 C 948 636 947 634 946 633 C 937 621 929 615 911 606 C 908 604 905 603 905 602 C 904 602 901 600 897 598 C 894 596 890 594 890 594 C 890 593 886 591 882 589 C 878 587 873 584 870 583 C 868 581 866 580 866 580 C 865 580 854 574 853 572 C 852 572 850 571 849 571 C 847 570 846 570 846 569 C 846 569 844 567 842 566 C 839 565 837 563 837 562 C 836 562 835 561 835 561 C 833 561 830 559 815 551 C 813 551 812 549 811 548 C 810 548 809 547 808 547 C 807 547 796 541 795 539 C 794 538 793 538 792 538 C 791 538 789 537 787 535 C 785 533 783 532 782 532 C 781 532 775 529 771 526 C 769 525 768 524 767 524 C 767 524 764 523 762 521 C 759 519 757 518 756 518 C 756 518 754 517 753 516 C 751 515 747 512 743 510 C 740 508 735 506 733 504 C 724 500 722 498 717 496 C 711 492 708 491 704 488 C 701 487 698 485 697 484 C 696 484 693 482 691 480 C 688 479 685 477 683 476 C 681 475 679 474 679 473 C 678 473 677 472 676 472 C 675 472 673 471 672 470 C 670 469 667 467 665 466 C 663 466 659 463 656 461 C 653 460 651 458 650 458 C 650 458 648 456 645 455 C 642 453 639 451 639 451 C 638 451 636 450 635 449 C 634 448 631 447 630 446 C 624 443 610 435 609 434 C 608 434 607 433 607 433 C 606 433 602 431 597 428 C 592 425 588 422 586 422 C 585 421 584 420 584 419 C 583 419 582 418 581 418 C 580 418 578 417 577 416 C 576 415 572 413 570 412 C 565 410 557 405 547 399 C 545 398 541 396 538 395 C 535 393 533 391 533 390 C 532 390 531 389 530 389 C 530 389 527 388 524 386 C 522 385 518 383 516 382 C 507 377 500 373 499 372 C 499 371 498 371 497 371 C 496 371 494 370 494 369 C 493 368 491 367 491 367 C 490 367 488 366 485 364 C 483 362 480 361 480 361 C 479 361 477 360 476 359 C 475 358 473 357 473 357 C 472 357 469 355 465 353 C 442 339 421 332 409 336 M 75 401 C 74 402 71 403 69 403 C 62 406 51 415 51 419 C 51 419 50 420 49 421 C 46 425 47 451 50 457 C 57 469 67 475 79 475 C 82 475 85 476 87 476 C 88 478 91 478 99 478 C 117 478 142 480 143 481 C 144 482 148 482 154 482 C 159 482 164 482 164 483 C 165 484 184 484 185 483 C 185 482 186 482 188 482 C 189 482 190 481 191 481 C 192 480 193 479 195 479 C 198 478 206 470 209 465 C 210 463 211 461 212 461 C 214 459 213 433 210 428 C 204 418 194 410 186 409 C 177 407 149 405 134 404 C 125 403 113 403 107 402 C 88 400 77 400 75 401";

/**
 * Max-level custom vector cursor:
 * - Real potrace SVG paths (optimized & integer-rounded for weak connections)
 * - 60–144fps GPU-composited tracking (requestAnimationFrame + translate3d, zero re-renders)
 * - Zero overhead on touch / coarse-pointer devices
 * - Instant theme sync via CSS custom properties (:root / .dark)
 * - Smooth, satisfying ease-in-out hover & click micro-interactions
 */
export function CustomCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine) and (hover: hover)');
    if (!mq.matches) return;

    const el = cursorRef.current;
    const inner = innerRef.current;
    if (!el || !inner) return;

    let rafId = 0;
    let targetX = -100;
    let targetY = -100;
    let visible = false;

    const updatePosition = () => {
      rafId = 0;
      el.style.transform = `translate3d(${targetX}px, ${targetY}px, 0)`;
    };

    const schedulePosition = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updatePosition);
    };

    const rootEl = document.documentElement;
    const setVisible = (next: boolean) => {
      if (visible === next) return;
      visible = next;
      el.dataset.visible = next ? 'true' : 'false';
      // Only hide the native OS cursor while our custom cursor is visibly
      // tracking inside a focused window. This guarantees Chrome native
      // popups (PWA install dialog, file pickers, print, alerts) and crash
      // boundaries always keep the normal system cursor visible.
      if (next && document.hasFocus()) {
        rootEl.classList.add('bookzi-custom-cursor-active');
      } else {
        rootEl.classList.remove('bookzi-custom-cursor-active');
      }
    };

    const savePosition = (x: number, y: number) => {
      try {
        sessionStorage.setItem('bookzi:cursor-pos', `${Math.round(x)},${Math.round(y)}`);
      } catch {
        // ignore storage errors
      }
    };

    // Restore last known cursor position immediately on load/refresh (only if focused)
    if (document.hasFocus()) {
      try {
        const saved = sessionStorage.getItem('bookzi:cursor-pos');
        if (saved) {
          const [sx, sy] = saved.split(',').map(Number);
          if (Number.isFinite(sx) && Number.isFinite(sy) && sx >= 0 && sy >= 0) {
            targetX = sx;
            targetY = sy;
            el.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;
            setVisible(true);
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    const syncFromEvent = (e: MouseEvent | PointerEvent) => {
      if ('pointerType' in e && e.pointerType === 'touch') {
        setVisible(false);
        return;
      }
      if (!document.hasFocus()) {
        setVisible(false);
        return;
      }
      targetX = e.clientX;
      targetY = e.clientY;
      setVisible(true);
      schedulePosition();
      savePosition(e.clientX, e.clientY);

      const target = e.target as Element | null;
      inner.dataset.hover = target?.closest?.(INTERACTIVE_SELECTOR) ? 'true' : 'false';
    };

    const handlePointerDown = (e: PointerEvent) => {
      syncFromEvent(e);
      if (e.pointerType !== 'touch' && document.hasFocus()) {
        inner.dataset.clicking = 'true';
      }
    };

    const resetClick = () => {
      inner.dataset.clicking = 'false';
    };

    const handleMouseLeave = () => setVisible(false);
    const handleMouseEnter = (e: MouseEvent) => syncFromEvent(e);
    const handleWindowBlur = () => {
      resetClick();
      setVisible(false);
      rootEl.classList.remove('bookzi-custom-cursor-active');
    };
    const handleWindowFocus = () => {
      // Wait for next pointer move inside the page to re-activate custom cursor
      resetClick();
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        resetClick();
        setVisible(false);
        rootEl.classList.remove('bookzi-custom-cursor-active');
      }
    };

    // Use capture: true so modals, forms, or stopPropagation() can NEVER lock the cursor
    window.addEventListener('pointermove', syncFromEvent, { passive: true, capture: true });
    window.addEventListener('mousemove', syncFromEvent, { passive: true, capture: true });
    window.addEventListener('pointerover', syncFromEvent, { passive: true, capture: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true, capture: true });
    window.addEventListener('pointerup', resetClick, { passive: true, capture: true });
    window.addEventListener('mouseup', resetClick, { passive: true, capture: true });
    window.addEventListener('pointercancel', resetClick, { passive: true, capture: true });
    window.addEventListener('dragend', resetClick, { passive: true, capture: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    document.addEventListener('mouseenter', handleMouseEnter);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rootEl.classList.remove('bookzi-custom-cursor-active');
      window.removeEventListener('pointermove', syncFromEvent, { capture: true });
      window.removeEventListener('mousemove', syncFromEvent, { capture: true });
      window.removeEventListener('pointerover', syncFromEvent, { capture: true });
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      window.removeEventListener('pointerup', resetClick, { capture: true });
      window.removeEventListener('mouseup', resetClick, { capture: true });
      window.removeEventListener('pointercancel', resetClick, { capture: true });
      window.removeEventListener('dragend', resetClick, { capture: true });
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('mouseenter', handleMouseEnter);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return (
    <div ref={cursorRef} aria-hidden="true" data-visible="false" className="bookzi-cursor-root">
      <div ref={innerRef} data-hover="false" data-clicking="false" className="bookzi-cursor-inner">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1080" shapeRendering="geometricPrecision" className="bookzi-cursor-svg bookzi-cursor-normal">
          <path d={NORMAL_OUTER} className="bookzi-cursor-shape" fillRule="evenodd" />
        </svg>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1080" shapeRendering="geometricPrecision" className="bookzi-cursor-svg bookzi-cursor-click">
          <path d={CLICK_OUTER} className="bookzi-cursor-shape" fillRule="evenodd" />
        </svg>
      </div>
    </div>
  );
}
