*> ==========================================================
*> MIMIR'S WELL - bookstore.cbl
*> This COBOL program does ALL the order business logic:
*>   - checks the cart, book IDs, quantities, prices, stock
*>   - calculates each subtotal and the grand total
*>   - calculates the remaining stock
*>   - prints a result for Node.js to read
*>
*> INPUT  (read from standard input, one line at a time):
*>   Line 1       : number of items in the cart  (2 digits, e.g. 02)
*>   Next N lines : one line per book, fixed positions:
*>                  cols 1-2   book ID
*>                  cols 3-7   quantity  (sign + 4 digits, e.g. +0002)
*>                  cols 8-12  price in pesos
*>                  cols 13-16 stock available
*>
*> OUTPUT (printed with DISPLAY, fields separated by "|"):
*>   STATUS|OK            or   STATUS|ERROR|message
*>   ITEM|id|qty|price|subtotal|remaining      (one per book)
*>   TOTAL|grand total
*>
*> Compile:  cobc -x -free -o bookstore backend/bookstore.cbl
*> ==========================================================
IDENTIFICATION DIVISION.
PROGRAM-ID. BOOKSTORE.

DATA DIVISION.
WORKING-STORAGE SECTION.

*> The first input line: how many books are in the cart.
01 WS-COUNT-LINE.
   05 WS-COUNT          PIC 99.
   05 FILLER            PIC X(78).

*> Every following input line: one book.
01 WS-ITEM-LINE.
   05 IN-ID             PIC 99.
   05 IN-QTY            PIC S9(4) SIGN LEADING SEPARATE.
   05 IN-PRICE          PIC 9(5).
   05 IN-STOCK          PIC 9(4).
   05 FILLER            PIC X(64).

*> A small table where we keep each book's results (max 10 books).
01 RESULT-TABLE.
   05 RESULT-ROW OCCURS 10 TIMES.
      10 R-ID           PIC 99.
      10 R-QTY          PIC 9(4).
      10 R-PRICE        PIC 9(5).
      10 R-SUBTOTAL     PIC 9(9).
      10 R-REMAINING    PIC 9(4).

01 WS-GRAND-TOTAL       PIC 9(9) VALUE 0.
01 WS-I                 PIC 99   VALUE 0.
01 WS-OK                PIC X    VALUE "Y".
01 WS-MESSAGE           PIC X(80) VALUE SPACES.
01 WS-STOCK-EDIT        PIC Z(3)9.
01 WS-MAX-ID            PIC 99   VALUE 6.
01 WS-MAX-ITEMS         PIC 99   VALUE 10.

PROCEDURE DIVISION.

MAIN-PARA.
    *> Step 1: read and check the number of items
    MOVE SPACES TO WS-COUNT-LINE
    ACCEPT WS-COUNT-LINE
    PERFORM CHECK-CART-SIZE

    *> Step 2: read and check every book, one by one
    IF WS-OK = "Y"
        PERFORM CHECK-ONE-ITEM
            VARYING WS-I FROM 1 BY 1
            UNTIL WS-I > WS-COUNT OR WS-OK = "N"
    END-IF

    *> Step 3: print the result for Node.js
    IF WS-OK = "Y"
        PERFORM SHOW-SUCCESS
    ELSE
        DISPLAY "STATUS|ERROR|" FUNCTION TRIM(WS-MESSAGE)
    END-IF
    STOP RUN.

CHECK-CART-SIZE.
    IF WS-COUNT NOT NUMERIC
        MOVE "N" TO WS-OK
        MOVE "The order could not be read." TO WS-MESSAGE
    ELSE
        IF WS-COUNT = 0
            MOVE "N" TO WS-OK
            MOVE "Your cart is empty. Please add a book first."
                TO WS-MESSAGE
        END-IF
        IF WS-COUNT > WS-MAX-ITEMS
            MOVE "N" TO WS-OK
            MOVE "Too many different books in one order."
                TO WS-MESSAGE
        END-IF
    END-IF.

CHECK-ONE-ITEM.
    MOVE SPACES TO WS-ITEM-LINE
    ACCEPT WS-ITEM-LINE

    *> Rule: every number must really be a number
    IF IN-ID NOT NUMERIC OR IN-QTY NOT NUMERIC
       OR IN-PRICE NOT NUMERIC OR IN-STOCK NOT NUMERIC
        MOVE "N" TO WS-OK
        MOVE "Order data is not valid." TO WS-MESSAGE
    END-IF

    *> Rule: product ID must be valid (1 up to WS-MAX-ID)
    IF WS-OK = "Y" AND (IN-ID < 1 OR IN-ID > WS-MAX-ID)
        MOVE "N" TO WS-OK
        MOVE SPACES TO WS-MESSAGE
        STRING "Book ID " IN-ID " does not exist."
            DELIMITED BY SIZE INTO WS-MESSAGE
    END-IF

    *> Rule: quantity must be greater than zero
    IF WS-OK = "Y" AND IN-QTY < 1
        MOVE "N" TO WS-OK
        MOVE "Quantity must be greater than zero." TO WS-MESSAGE
    END-IF

    *> Rule: price must be valid
    IF WS-OK = "Y" AND IN-PRICE < 1
        MOVE "N" TO WS-OK
        MOVE "Book price is not valid." TO WS-MESSAGE
    END-IF

    *> Rule: quantity must not be more than the stock
    IF WS-OK = "Y" AND IN-QTY > IN-STOCK
        MOVE "N" TO WS-OK
        MOVE IN-STOCK TO WS-STOCK-EDIT
        MOVE SPACES TO WS-MESSAGE
        STRING "Not enough stock for Book ID " IN-ID ". Only "
            FUNCTION TRIM(WS-STOCK-EDIT) " left."
            DELIMITED BY SIZE INTO WS-MESSAGE
    END-IF

    *> Everything is fine: do the math for this book
    IF WS-OK = "Y"
        PERFORM CALCULATE-ITEM
    END-IF.

CALCULATE-ITEM.
    MOVE IN-ID    TO R-ID(WS-I)
    MOVE IN-QTY   TO R-QTY(WS-I)
    MOVE IN-PRICE TO R-PRICE(WS-I)
    COMPUTE R-SUBTOTAL(WS-I)  = IN-QTY * IN-PRICE
    COMPUTE R-REMAINING(WS-I) = IN-STOCK - IN-QTY
    COMPUTE WS-GRAND-TOTAL = WS-GRAND-TOTAL + R-SUBTOTAL(WS-I).

SHOW-SUCCESS.
    DISPLAY "STATUS|OK"
    PERFORM VARYING WS-I FROM 1 BY 1 UNTIL WS-I > WS-COUNT
        DISPLAY "ITEM|" R-ID(WS-I) "|" R-QTY(WS-I) "|"
            R-PRICE(WS-I) "|" R-SUBTOTAL(WS-I) "|"
            R-REMAINING(WS-I)
    END-PERFORM
    DISPLAY "TOTAL|" WS-GRAND-TOTAL.
