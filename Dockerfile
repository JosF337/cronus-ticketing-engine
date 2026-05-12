# Use an official, lightweight Python image
FROM python:3.10-slim

# Set the working directory inside the container
WORKDIR /code

# Copy the requirements file and install dependencies
COPY ./requirements.txt /code/requirements.txt
RUN pip install --no-cache-dir --upgrade -r /code/requirements.txt

# Copy your actual application code into the container
COPY ./app /code/app
COPY ./static /code/static

# Create the uploads directory so file attachments don't crash
RUN mkdir -p /code/static/uploads

# Expose the port FastAPI runs on
EXPOSE 8000

# Command to boot the Uvicorn server
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]