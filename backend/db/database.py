import mysql.connector
from mysql.connector import Error

def get_connection():
    try:
        conn = mysql.connector.connect(
            host="localhost",
            user="root",
            password="1234",
            database="learning_ai"
        )
        return conn
    except Error as e:
        print("Error:", e)
        return None


# ✅ ADD THIS (fix import error)
def get_db():
    return get_connection()