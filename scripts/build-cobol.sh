#!/bin/sh
# Compiles the COBOL program into backend/bookstore
set -e
cobc -x -free -o backend/bookstore backend/bookstore.cbl
echo "COBOL compiled: backend/bookstore"
