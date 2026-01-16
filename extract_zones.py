from dbfread import DBF

# Replace with the correct path to your taxi_zones.dbf file
dbf_file_path = "taxi_zones.dbf"  # e.g., 'C:/path_to_your_file/taxi_zones.dbf'

# Try reading the DBF file
try:
    table = DBF(dbf_file_path)

    # Print the field names (columns) to check the structure
    print("Field names:", table.field_names)

    # Extract and display a few rows of data to check the structure
    print("\nSample Records:")
    for record in table:
        print(record)  # Displaying each record (row) in the table

except Exception as e:
    print(f"Error reading the file: {e}")
